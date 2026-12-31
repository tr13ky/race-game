#!/usr/bin/env node
// Clean-up discard ruling (designer, 2026-12-17): a card discarded FROM HAND at clean up fires its "when discarded" triggers
// (and Coyote's copy of them); a card leaving PLAY into the discard at clean up does not. Usage: node cleanup-discard.cjs <repoDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('../cardtests/pw.cjs');
const dir=path.resolve(process.argv[2]||'.');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cleandisc-'));
for(const f of ['engine.js','ai.js','net.js','rl.js'])if(fs.existsSync(path.join(dir,f)))fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
fs.cpSync(path.join(dir,'data'),path.join(tmp,'data'),{recursive:true});
fs.copyFileSync(path.join(dir,'core.js'),path.join(tmp,'core.js'));fs.writeFileSync(path.join(tmp,'race-prototype.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(dir,d)))fs.symlinkSync(path.join(dir,d),path.join(tmp,d),'junction');
(async()=>{
  const b=await chromium.launch();const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.goto('file://'+path.join(tmp,'race-prototype.html'));
  await page.waitForFunction(()=>typeof newGame==='function'&&typeof mk==='function',null,{timeout:30000});
  // where: 'hand' (discarded from hand at clean up), 'play' (in a District at clean up), 'playEffect' (in play, discarded by a card effect, not clean up)
  // coyote: put a Coyote in play (doubles discard triggers). Returns number of queued triggers for the card.
  const run=(name,where,coyote)=>page.evaluate(async([name,where,coyote])=>{
    window.loop=async function(){};
    newGame(['Me','Opp'],false,{sim:true,pool:'all',ai:[]});
    G.over=false;G.pending=[];G.popQ=[];G.log=[];
    const id=Object.keys(CARDS).find(k=>CARDS[k].name===name);if(!id)return {err:'no card '+name};
    const p=G.players[0];p.hand=[];p.discard=[];
    if(coyote){const cy=mk(Object.keys(CARDS).find(k=>CARDS[k].name==='Coyote'),0);cy.faceUp=true;G.districts[1].cards=[cy]}
    const c=mk(id,0);c.faceUp=true;
    if(where==='hand')p.hand.push(c);else G.districts[0].cards=[c];
    G.phase=where==='playEffect'?'Buy':'Clean up';
    G.pending=[];
    if(where==='hand')await discardFromHand(c);else discardCard(c);
    const n=G.pending.filter(e=>e.c===c).length;
    return {n,inDiscard:p.discard.includes(c)};
  },[name,where,coyote]);
  let pass=0,fail=0;const t=(label,r,want)=>{const ok=!r.err&&r.inDiscard&&r.n===want;ok?pass++:fail++;console.log((ok?'PASS ':'FAIL ')+label+`  triggers=${r.n} (want ${want})`+(ok?'':' '+JSON.stringify(r)))};
  // "from hand or a card effect" / "when put in discard" cards with a discard trigger on the card itself
  for(const nm of ['Terrorist','Bat','Intern','Patriots','Proletariat','Houthi Pirates','Fish Ins','Ghostly Grifter','Education Camp','Trading Card Scalper']){
    t(nm+': hand discard at clean up fires',await run(nm,'hand'),1);
    t(nm+': in play at clean up does not',await run(nm,'play'),0);
  }
  // Kill (play -> discard) outside clean up is unaffected
  t('Proletariat: killed in play outside clean up still fires',await run('Proletariat','playEffect'),1);
  t('Terrorist: killed in play outside clean up still fires',await run('Terrorist','playEffect'),1);
  // Coyote copies discard triggers: sees the hand discard (2 copies), not the in-play clean-up move
  t('Coyote + Proletariat from hand: doubled',await run('Proletariat','hand',true),2);
  t('Coyote + Proletariat in play at clean up: nothing',await run('Proletariat','play',true),0);
  // Chinese Businesswoman: printed "When put in discard" (any move), fires from hand and from play at clean up
  // "When put in discard" (any move)
  t('Foreign AIds: hand at clean up fires',await run('Foreign AIds','hand'),1);
  t('Foreign AIds: in play at clean up fires',await run('Foreign AIds','play'),1);
  t('Chinese Businesswoman: hand at clean up fires',await run('Chinese Businesswoman','hand'),1);
  t('Chinese Businesswoman: in play at clean up fires (any move into discard, per earlier ruling)',await run('Chinese Businesswoman','play'),1);
  if(errs.length){console.log('PAGE ERRORS',errs.slice(0,3));fail++}
  console.log(`\n${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
