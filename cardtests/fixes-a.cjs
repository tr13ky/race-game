#!/usr/bin/env node
// Regression scenarios for None / Cancel on target choices (and Trading Card Scalper); the generic sweep of every ability is fixes-e.cjs.  Usage: node cardtests/fixes-a.cjs <codeDir>
// Unlike run.cjs, the prompts are the REAL ones (G.target on the table, or the #modal list), so what may be declined is what a player sees.
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixesa-'));
for(const f of ['core.js','engine.js','ai.js','net.js','rl.js'])fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
fs.cpSync(path.join(dir,'data'),path.join(tmp,'data'),{recursive:true});
fs.writeFileSync(path.join(tmp,'p.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(dir,d)))fs.symlinkSync(path.join(dir,d),path.join(tmp,d),'junction');

// ---- in-page helpers ----
function install(){
  const H=window.H={};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  H.reset=()=>{
    window.loop=async()=>{};window.clsAutoPass=()=>true;if(window.G)G.over=true;
    const m=document.getElementById('modal');m.hidden=true;m.innerHTML='';
    newGame(['Me','Opp'],false,{pool:'all',ai:[]});document.querySelector('#game').hidden=false;
    G.round=3;G.phase='Activate';G.president=0;G.viewer=0;G.seat=0;G.actor=null;G.ui={mode:'activate',p:0};G.pending=[];G.popQ=[];G.stack=[];G.log=[];
    G.districts.forEach(d=>{d.cards=[];d.corps=[];d.slot=[];d.policy={...NO_POLICY}});
    G.players.forEach(p=>{p.hand=[];p.deck=[];p.discard=[];p.purged=[];p.classified=[];p.money=0;p.pop=0;p.net=0;p.popStart=0;p.upop=0;p.upHit=false;p.downHit=false});
  };
  H.put=(name,o=0,d=0)=>{const c=mk(slug(name),o);c.faceUp=true;G.districts[d].cards.push(c);return c};
  H.zone=(name,o,z)=>{const c=mk(slug(name),o);G.players[o][z].push(c);return c};
  H.policy=(n,d=0)=>{G.districts[d].policy=polInst(POLICY_DATA[n-1]);return polSrc(G.districts[d])};
  // the open prompt, or null when the action has finished
  H.prompt=async run=>{
    for(let i=0;i<150;i++){
      if(G.target){const t=G.target;return {via:'table',kind:t.kind,cancel:!!t.cancel,optional:!!t.optional,label:[t.optional?t.noneLabel||'None':null,t.back?'Cancel':null].filter(Boolean).join('+')||null,ok:t.kind==='card'?[...t.ok].map(u=>def(findCard(u)).name).sort():[],title:t.title}}
      const m=document.getElementById('modal');if(!m.hidden){const b=[...m.querySelectorAll('.opts button')].map(x=>x.textContent.trim());return {via:'list',buttons:b,label:b.filter(x=>/^(none|cancel|done picking)$/i.test(x)).join('+')||null,title:m.querySelector('h3').textContent}}
      if(run&&run.done)return null;
      await sleep(20);
    }
    return {via:'stuck'};
  };
  H.start=fn=>{const r={done:false,err:null};r.p=(async()=>{try{await fn();await flushPending()}catch(e){r.err=String(e&&e.stack||e)}r.done=true})();return r};
  H.act=(c,i)=>{if(i!=null)c.__actPick=i;G.ui={mode:'activate',p:c.owner};return H.start(()=>applyTool(c,'act'))};
  // answer: a card, a button label regex, null (pick None) or 'cancel' (take the Activate back)
  H.answer=async v=>{
    const m=document.getElementById('modal');
    if(G.target){const t=G.target;if(v===null)pickTarget(null);else if(v==='cancel')pickTarget('__back');else if(v instanceof RegExp||typeof v==='number')pickTarget(typeof v==='number'?v:null);else if(t.kind==='player'||t.kind==='district')pickTarget(v);else if(v.D){tgtCorp(v.d,v.i)}else pickTarget(v)}
    else{const bs=[...m.querySelectorAll('.opts button')];const b=v===null?bs.find(x=>/^(none|done picking)$/i.test(x.textContent.trim())):v==='cancel'?bs.find(x=>x.textContent.trim()==='Cancel'):v instanceof RegExp?bs.find(x=>v.test(x.textContent)):bs.find(x=>x.textContent.includes(def(v).name));if(b)b.click()}
    await sleep(40);
  };
  H.leftover=()=>[G.pending.length,G.stack.length,!!G.__fx];
  H.used=c=>({activated:!!c.activated,acts:c.acts||0,usedAct:Object.keys(c.usedAct||{}).length});
}

// ---- scenarios: each returns a list of [what, got, want] ----
const S={};
S['Baby Rattler: both kills required (no Skip), pickTarget(null) rejected']=async()=>{
  H.reset();const br=H.put('Baby Rattler'),mine=H.put('Voter'),theirs=H.put('Voter',1),out=[];
  const run=H.act(br);let p=await H.prompt(run);out.push(['first: no decline button',p.label,null]);
  await H.answer(null);p=await H.prompt(run);out.push(['still asked after pickTarget(null)',p&&p.via,'table']);
  await H.answer(mine);p=await H.prompt(run);out.push(['second: no decline button',p&&p.label,null]);
  await H.answer(null);await H.answer(theirs);await H.prompt(run);
  out.push(['both killed',[inPlay(mine),inPlay(theirs)],[false,false]]);return out};
S['Plane 2-4: first target can be backed out, the whole activation is undone, then used normally']=async()=>{
  H.reset();const pl=H.put('Plane 2-4'),mine=H.put('Voter'),out=[];
  let run=H.act(pl,1);let p=await H.prompt(run);await H.answer(/Kill a unit/);p=await H.prompt(run);out.push(['first target offers Cancel',p.label,'None+Cancel']);
  await H.answer('cancel');p=await H.prompt(run);out.push(['ability over',p,null]);
  out.push(['card unused',H.used(pl),{activated:false,acts:0,usedAct:0}]);out.push(['unit alive',inPlay(mine),true]);out.push(['nothing left on the stack',G.stack.length,0]);
  run=H.act(pl,1);await H.prompt(run);await H.answer(/Kill a unit/);await H.prompt(run);await H.answer(mine);await H.prompt(run);
  out.push(['can activate again and it works',[inPlay(mine),H.used(pl).activated],[false,true]]);return out};
S['Cost refunded on Cancel (Music Cultists pays 5 popularity, Mafia for Hire $1)']=async()=>{
  H.reset();const mc=H.put('Music Cultists'),o=H.put('Voter',1),out=[];G.players[0].pop=4;
  let run=H.act(mc);let p=await H.prompt(run);out.push(['Cancel offered',p.label,'None+Cancel']);out.push(['cost taken while choosing',G.players[0].pop,-1]);
  await H.answer('cancel');await H.prompt(run);const q=G.players[0];out.push(['popularity restored',[q.pop,q.net,q.upop,!!q.popDirty],[4,0,0,false]]);out.push(['unused',H.used(mc).activated,false]);
  H.reset();const m=H.put('Mafia for Hire');H.put('Voter',1);G.players[0].money=1;G.players[0].pop=-1;
  run=H.act(m);p=await H.prompt(run);await H.answer('cancel');await H.prompt(run);out.push(['money restored',[G.players[0].money,H.used(m).activated],[1,false]]);return out};
S['Cancel drops the queued "when activated" triggers']=async()=>{
  H.reset();const liz=H.put('Lizard'),red=H.put('Voter Fraud'),out=[];
  G.districts[0].cards.push(Object.assign(mk(slug('Ban Shrooms'),0),{faceUp:true}));const bs=G.districts[0].cards[2];bs.extraFac=['Conspiracy'];
  red.votes=1;const v0=liz.votes||0;const run=H.act(bs);const p=await H.prompt(run);out.push(['Cancel offered',p&&p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);
  out.push(['Lizard got no vote',(liz.votes||0)-v0,0]);out.push(['unused',H.used(bs).activated,false]);return out};
S['Card in a non-play zone (Alien, list): None and Cancel on the first choice']=async()=>{
  H.reset();const al=H.put('Alien'),h=H.zone('Protestor',1,'discard'),out=[];
  const run=H.act(al);const p=await H.prompt(run);out.push(['label',p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);out.push(['undone',[H.used(al).activated,G.players[1].discard.length],[false,1]]);return out};
S['After an effect happened the target is required (Info Radio Host: corp first)']=async()=>{
  H.reset();const r=H.put('Info Radio Host'),c=H.zone('Voter',0,'classified'),out=[];
  const run=H.act(r);let p=await H.prompt(run);if(p&&p.via==='list'&&/District/i.test(p.title))throw new Error('unexpected');
  out.push(['no Cancel / None',p&&p.label,null]);await H.answer(null);p=await H.prompt(run);out.push(['still asked',!!p,true]);await H.answer(c);await H.prompt(run);
  out.push(['purged',G.players[0].purged.length,1]);return out};
S['Phase End (Exorcist) offers None, no Cancel']=async()=>{
  H.reset();H.put('Exorcist');const v=H.zone('Voter',1,'purged'),out=[];
  const run=H.start(()=>cardsPhaseEnd());let p=await H.prompt(run);out.push(['None only',p.label,'None']);await H.answer(v);
  for(let i=0;i<3;i++){p=await H.prompt(run);if(!p)break;await H.answer(p.via==='list'?/Activate|Play|./:0)}
  out.push(['played',inPlay(v),true]);return out};
S['Forced policy effect (Control: purge) has no Skip for a human']=async()=>{
  H.reset();const a=H.put('Voter'),out=[];H.policy(4);
  const run=H.start(()=>runDistrictTrigger(0,'controllerPhaseEnd'));const p=await H.prompt(run);out.push(['prompted',!!p,true]);out.push(['no Skip / None',p&&p.label,null]);
  await H.answer(null);out.push(['not declined',inPlay(a),true]);await H.answer(a);await H.prompt(run);out.push(['purged',inPlay(a),false]);return out};
S['Granted Activate from a policy can be taken back']=async()=>{
  H.reset();const v=H.put('Pride Boys'),out=[];H.policy(8);
  const n=grantedActs(factionsOf(v),v).length;const run=H.start(()=>applyTool(v,'grant:0'));let p=await H.prompt(run);out.push(['granted',n,1]);out.push(['Cancel',p&&p.label,'Cancel']);
  await H.answer('cancel');await H.prompt(run);out.push(['unused',[!!v.activated,!!v.grantUsed,inPlay(v)],[false,false,true]]);return out};
S['Zone Activate (Ghosts) cancelled: once-per-turn not used']=async()=>{
  H.reset();const g=H.zone('Ghosts',0,'purged'),o=H.put('Voter',1),out=[];o.votes=1;
  const run=H.start(()=>applyTool(g,'zact:0'));const p=await H.prompt(run);out.push(['Cancel',p&&p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);
  out.push(['unused, still in purge pile',[g.zaRound===G.round,G.players[0].purged.includes(g)],[false,true]]);return out};
S['Printed "may" and "any number" stay declinable (FOX, Wiki Leaks, policy "may choose")']=async()=>{
  H.reset();const fox=H.put('FOX'),v=H.put('Pride Boys',0,1),out=[];
  let run=H.act(fox);let p=await H.prompt(run);await H.answer(/Yes/);p=await H.prompt(run);out.push(['FOX: None',p&&p.label,'None']);await H.answer(null);p=await H.prompt(run);await H.answer(/No/);await H.prompt(run);
  out.push(['FOX: no Attack given',v.atkMod,0]);
  H.reset();const w=H.put('Wiki Leaks');H.zone('Voter',0,'hand');run=H.act(w);p=await H.prompt(run);out.push(['Wiki Leaks: None',p&&p.label,'None']);await H.answer(null);await H.prompt(run);
  out.push(['nothing played, card used',[G.players[0].hand.length,!!w.activated],[1,true]]);
  H.reset();H.put('Voter');G.players[0].vp=0;G.players[1].vp=2;H.policy(25);run=H.start(()=>runDistrictTrigger(0,'phaseEnd'));p=await H.prompt(run);out.push(['policy may: None',p&&p.label,'None']);await H.answer(null);await H.prompt(run);return out};
S['Hand choices offer None and Cancel: Moon plays a card, AI discards a card']=async()=>{
  H.reset();const moon=H.put('Moon');H.zone('Voter',0,'hand');const out=[];moon.__actPick=1;
  let run=H.act(moon);let p=await H.prompt(run);out.push(['Moon first choice: Cancel',p&&p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);out.push(['undone',[G.players[0].hand.length,!!moon.activated],[1,false]]);
  H.reset();const ai=H.put('AI'),a=H.zone('Voter',0,'hand');run=H.act(ai);p=await H.prompt(run);out.push(['AI: None and Cancel',p&&p.label,'None+Cancel']);await H.answer(a);await H.prompt(run);out.push(['$2',G.players[0].money,2]);return out};
S['Each-player choices are required (Voter ID), a trigger offers None (Proletariat)']=async()=>{
  H.reset();const vid=H.put('Voter ID'),a=H.zone('Voter',0,'hand'),b=H.zone('Voter',1,'hand'),out=[];
  let run=H.act(vid);for(const c of [a,b]){const p=await H.prompt(run);out.push(['no decline',p&&p.label,null]);await H.answer(c)}await H.prompt(run);
  H.reset();const pro=H.zone('Proletariat',0,'hand'),u=H.put('Voter');run=H.start(()=>discardFromHand(pro));const p=await H.prompt(run);out.push(['trigger: None',p&&p.label,'None']);await H.answer(u);await H.prompt(run);return out};
S['Bots and seat takeover never decline a required prompt']=async()=>{
  H.reset();const s=H.put('Silence'),mine=H.put('Voter'),out=[];mine.silenced=true;s.silenced=true;
  G.players[0].ai=makeAI('hard');G.players[0].ai.eps=0;
  const r=aiPickCard(G.players[0],'choose a target that is silenced',[mine],false,{harm:1,deny:'silence'});out.push(['bot picks its least-bad card',!!r,true]);
  const run=H.start(async()=>{G.actor=0;const t=await chooseCard('choose a target that is silenced',c=>c===mine,{ai:{kind:'target',harm:1}});window.__r=t});await H.prompt(run);await H.prompt(run);out.push(['no hang',[run.done,window.__r===mine],[true,true]]);
  H.reset();const br=H.put('Baby Rattler'),t=H.put('Voter');const run2=H.act(br);await H.prompt(run2);
  G.players[0].ai=makeAI('hard');netResolveSeat(0);await H.prompt(null);await new Promise(r=>setTimeout(r,1500));out.push(['takeover finished the required kill',[G.target==null||!!G.target,inPlay(br)&&inPlay(t)],[true,false]]);return out};
S['Buy box "Purge 1" (Resentment, Paranoia) stays optional']=async()=>{
  const out=[];for(const n of ['Resentment','Paranoia']){H.reset();const v=H.put('Voter'),p=G.players[0];p.money=9;G.shop=[slug(n)];
    const run=H.start(()=>buyCard(p,0));const q=await H.prompt(run);out.push([n+': can be declined',!!q,true]);await H.answer(null);await H.prompt(run);
    out.push([n+': bought, nothing purged',[run.done,inPlay(v),p.purged.length,p.money<9],[true,true,0,true]])}return out};
S['Manual tool "Kill a unit" can still be closed']=async()=>{
  H.reset();const v=H.put('Voter'),out=[];const run=H.start(()=>kill(G.players[0]));const p=await H.prompt(run);out.push(['Cancel',p&&p.label,'Cancel']);await H.answer('cancel');await H.prompt(run);out.push(['nothing killed',inPlay(v),true]);return out};
// ---- A2 Trading Card Scalper ----
const scalp=async setup=>{
  H.reset();const sc=H.put('Trading Card Scalper',1,0),other=H.put('Voter',1,1),kill=H.put('Assassinate',0,2);const extra=setup(sc)||{};
  const run=H.act(kill);const p=await H.prompt(run);const ok=p&&p.ok;await H.answer(null);await H.prompt(run);return ok||[]};
S['Scalper: still forces targets when it can legally be targeted']=async()=>[['only the Scalper',await scalp(()=>{}),['Trading Card Scalper']]];
S['Scalper in "Cards here cannot be targeted" District: everyone targets normally']=async()=>[['others targetable',(await scalp(()=>{H.policy(20,0)})).includes('Voter'),true],['Scalper not offered',(await scalp(()=>{H.policy(20,0)})).includes('Trading Card Scalper'),false]];
S['Scalper that can\'t be targeted: normal targeting']=async()=>[['others targetable',(await scalp(sc=>{sc.cants={targetOpp:'perm'}})).includes('Voter'),true]];
S['Scalper with an unaffordable targeting cost: normal targeting']=async()=>[['others targetable',(await scalp(sc=>{H.put('Old Enough to Vote',1,0);G.players[0].pop=-9;sc.extraFac=[];const r=def(sc).rule;window.__old=r.abilities;r.abilities=[...r.abilities,{on:'replace',event:'targeted',match:{by:'opp',self:true},cost:{pop:3},do:[]}]})).includes('Voter'),true],['restored',(()=>{const d=CARDS[slug('Trading Card Scalper')];d.rule.abilities=window.__old;return true})(),true]];
S['Scalper does not restrict an effect that can\'t reach cards in play']=async()=>{
  H.reset();H.put('Trading Card Scalper',1,0);const v=H.zone('Voter',1,'discard');const h=H.put('HOA',1,1);const s=H.put('Exorcist',0,2),out=[];H.zone('Voter',1,'purged');
  const run=H.start(()=>cardsPhaseEnd());const p=await H.prompt(run);out.push(['purge-pile card still offered',p&&(p.via==='list'?p.buttons.length:p.ok.length)>0,true]);return out};

// ---- merge of slices A and B/C/D: backing out together with their mechanics ----
S['merge: a cancelled Activate leaves no Deep State offer or queued event; the real one is offered']=async()=>{
  H.reset();H.put('Deep State');const al=H.put('Alien'),h=H.zone('Protestor',1,'discard'),out=[];G.players[0].pop=3;
  let run=H.act(al);let p=await H.prompt(run);out.push(['Cancel',p&&p.label,'None+Cancel']);await H.answer('cancel');p=await H.prompt(run);
  out.push(['no offer after Cancel',p,null]);out.push(['nothing left behind',H.leftover(),[0,0,false]]);out.push(['unused, unpaid',[H.used(al).activated,G.players[0].pop],[false,3]]);
  run=H.act(al);await H.prompt(run);await H.answer(h);let offered=false;
  for(let i=0;i<6;i++){p=await H.prompt(run);if(!p)break;if(/Deep State/.test(p.title)){offered=true;await H.answer(/^No$/)}else await H.answer(p.via==='list'?/./:0)}
  out.push(['offered on the real use',offered,true]);return out};
S['merge: Internet Forum Consultant + Fentanyl: Cancel only before the first target; after it None only']=async()=>{
  H.reset();const fen=H.put('Fentanyl',0,1),ifc=H.put('Internet Forum Consultant'),a=H.put('Voter'),b=H.put('Pride Boys'),out=[];
  let run=H.act(ifc);let p=await H.prompt(run);out.push(['first target: Cancel',p&&p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);
  out.push(['undone, Fentanyl not used',[H.used(ifc).activated,!!(fen.onceR&&Object.keys(fen.onceR).length),...H.leftover()],[false,false,0,0,false]]);
  run=H.act(ifc);await H.prompt(run);await H.answer(a);let n=0,second=null;
  for(let i=0;i<6;i++){p=await H.prompt(run);if(!p)break;if(p.via==='list'&&/purge/i.test(p.title)){n++;await H.answer(/^No$/)}else if(p.via==='table'&&p.kind==='card'){second=p.label;await H.answer(b)}else await H.answer(/No|Pass/)}
  out.push(['Fentanyl asked',n>0,true]);out.push(['second target: no Cancel',second,'None']);out.push(['vote placed, card used',[a.votes,H.used(ifc).activated],[1,true]]);return out};
S['merge: Hyperstition: the shop pick can be backed out; the wager (up to popularity+10) cannot']=async()=>{
  H.reset();const hy=H.put('Hyperstition'),out=[];G.players[0].pop=2;G.players[1].pop=-4;G.shop=[slug('Voter'),slug('Fast Food')];
  let run=H.act(hy);let p=await H.prompt(run);out.push(['Cancel',p&&p.label,'None+Cancel']);await H.answer('cancel');await H.prompt(run);
  out.push(['shop unchanged, unused',[G.shop.length,(G.limbo||[]).length,H.used(hy).activated],[2,0,false]]);
  run=H.act(hy);await H.prompt(run);await H.answer(/Voter/);p=await H.prompt(run);
  out.push(['wager 1: no Cancel/None',p&&p.label,null]);out.push(['opponent may wager 0..6',p&&p.buttons.length,7]);await H.answer(/^0$/);
  p=await H.prompt(run);out.push(['own wager 0..12, no Cancel',p&&[p.buttons.length,p.label],[13,null]]);await H.answer(/^12$/);
  for(let i=0;i<6;i++){p=await H.prompt(run);if(!p)break;await H.answer(p.via==='list'?/./:0)}
  out.push(['paid down to -10, card kept by winner',[G.players[0].pop<=-9,G.districts.some(d=>d.cards.some(c=>c.id===slug('Voter')&&c.owner===0))],[true,true]]);return out};
S['merge: removing votes from a card with printed votes and cancel keeps them']=async()=>{
  H.reset();const bs=H.put('Ban Shrooms'),v=H.put('Fentanyl',1),out=[];
  let run=H.act(bs);let p=await H.prompt(run);await H.answer('cancel');await H.prompt(run);out.push(['nothing removed',[v.vLost||0,H.used(bs).activated],[0,false]]);
  run=H.act(bs);await H.prompt(run);await H.answer(v);await H.prompt(run);out.push(['printed vote removed',[v.vLost,v.votes],[1,0]]);return out};

(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  for(const [name,fn] of Object.entries(S)){
    const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));
    let res;
    try{await page.goto('file://'+path.join(tmp,'p.html'));await page.waitForFunction(()=>typeof newGame==='function');await page.evaluate(`(${install})()`);
      const src=name.startsWith('Scalper')?`(async()=>{const scalp=${scalp};return await (${fn})()})()`:`(${fn})()`;
      res=await Promise.race([page.evaluate(src),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),15000))])}
    catch(e){res=[['ran',process.env.FIXDEBUG?e.message:e.message.split('\n')[0],'ok']]}
    const bad=res.filter(([,g,w])=>JSON.stringify(g)!==JSON.stringify(w));if(errs.length)bad.push(['page errors',errs[0],'none']);
    if(bad.length){fail++;console.log('FAIL',name,bad.map(([n,g,w])=>`\n     ${n}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`).join(''))}else{pass++;console.log('PASS',name)}
    await page.close();
  }
  await b.close();fs.rmSync(tmp,{recursive:true,force:true});
  console.log(`fixes-a: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
