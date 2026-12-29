#!/usr/bin/env node
// Policy tests: for EVERY policy (28), enact it in District 0 of a scripted game and assert what its printed text promises.
// The same scripted game runs on any build (the untouched baseline with its policy flags, or the rule-data build); results must match.
// Usage: node policies.cjs <repoDir> [--json out.json]     (<repoDir> holds core.js engine.js ai.js net.js rl.js data/ cards/ icons/)
// Expectations come from the policy TEXT (and Colin's rulings: ties for most/least VP include every tied player; held shop cards are bought by the
// controller at this turn's election (G.ctlTurn); votes in a no-pickup District stay on cards). The observations of the two builds are also compared by compare mode:
//   node policies.cjs <dirA> --compare <dirB>   (prints every observation that differs)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('../cardtests/pw.cjs');
const args=process.argv.slice(2);
const dir=path.resolve(args.find(a=>!a.startsWith('--')&&args[args.indexOf(a)-1]!=='--json'&&args[args.indexOf(a)-1]!=='--compare'));
const arg=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null};

// ---------------------------------------------------------------- in-page harness (stringified)
function install(){
  const PT=window.PT={tags:{},q:[],cands:[],steps:[]};
  const strip=s=>String(s==null?'':s).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
  const tg=c=>{if(!c)return null;if(c.uid==null)return String(c);for(const k in PT.tags)if(PT.tags[k]===c)return k;return c.id+'@'+c.owner};
  PT.tg=tg;
  const take=()=>PT.q.length?PT.q.shift():undefined;
  // prompts: scripted picks (tag name / true / false / null / number / 'Name:label'), default = first primary option
  window.choose=function(title,options){
    const vals=options.map(o=>o.value);PT.cands.push({t:strip(title),c:vals.map(v=>v&&v.uid!=null?tg(v):v)});
    let idx=-1;const e=take();
    if(e!==undefined){
      if(typeof e==='number')idx=e;
      else if(typeof e==='boolean')idx=vals.findIndex(v=>v===e);
      else if(e===null)idx=vals.findIndex(v=>v===null);
      else if(typeof e==='function')idx=e(options.map(o=>strip(o.label)));
      else if(typeof e==='string'){idx=vals.findIndex(v=>v&&v.uid!=null&&tg(v)===e);if(idx<0)idx=options.findIndex(o=>strip(o.label).toLowerCase().includes(e.toLowerCase()))}
    }
    if(idx<0||idx>=options.length){idx=options.findIndex(o=>o.primary&&!o.disabled);if(idx<0)idx=options.findIndex(o=>!o.disabled);if(idx<0)idx=0}
    return Promise.resolve(options[idx].value)};
  const _cc=window.chooseCard;PT.realChooseCard=_cc;
  window.chooseCard=async function(t,f,o){
    const pr=_cc(t,f,o);
    if(G.target&&G.target.kind==='card'){const ok=[...G.target.ok].map(findCard).filter(Boolean);PT.cands.push({t:strip(t),c:ok.map(tg),card:true});
      const e=take();let r=ok[0]||null;
      if(e===null||e==='none')r=null;else if(typeof e==='number')r=ok[e]||null;else if(typeof e==='string'){const c=ok.find(c=>tg(c)===e);if(c)r=c}
      pickTarget(r)}
    return pr};
  window.chooseDistrict=function(t,f=()=>true){const ok=G.districts.map((_,i)=>i).filter(f);PT.cands.push({t:strip(t),c:ok,district:true});const e=take();let r=ok[0];if(typeof e==='number'&&ok.includes(e))r=e;return Promise.resolve(ok.length?r:null)};
  window.choosePlayer=async function(t,f=()=>true){const ps=G.players.filter(f);return ps[0]||null};
  window.handoff=async()=>{};
  // test cards (no rules of their own, so nothing interferes with the policy): Fascist/Progressive/Foreigner units, Corporate/Conspiracy/Progressive non-units
  const base=CARDS.voter;
  const DEFS=[['tfas','T Fas',1,2,['Fascist']],['tpro','T Pro',1,2,['Progressive']],['tfor','T For',0,1,['Foreigner']],['tcor','T Cor',0,null,['Corporate']],['tcon','T Con',-2,null,['Conspiracy']],['tconp','T ConPos',2,null,['Conspiracy']],['tnon','T Non',0,null,['Progressive']],['tact','T Act',0,1,['Fascist']],['tact2','T Act2',1,1,['Corporate']]];
  for(const [id,name,pop,atk,fac] of DEFS){CARDS[id]={...base,id,name,pop,atk,cost:1,factions:fac};PRINTED[id]={pop,atk,cost:1,factions:[...fac]};RULE_OVR[name]={abilities:id==='tact'||id==='tact2'?[{on:'activate',do:[{a:'money',n:1,who:'me'}]}]:[]};compileCard(id)}
  // ---- scripted game
  PT.reset=function(n,o={}){
    o=o||{};window.loop=async function(){};if(window.G)G.over=true;
    newGame(['A','B'],false,{sim:true,pool:'all',ai:[]});
    PT.tags={};PT.q=[];PT.cands=[];PT.steps=[];window.__stepStub=null;
    G.over=false;G.pending=[];G.popQ=[];G.shop=[];G.shopDeck=(o.shopDeck||['intern','voter','rally','hoa','protestor']).slice();G.shopDiscard=[];G.log=[];G.stack=[];G.limbo=[];G.ctlTurn=null;
    G.round=3;G.phase='Activate';G.president=o.president||0;G.actor=null;G.noTgtUnits=false;G.ui={mode:'idle'};
    G.districts.forEach(d=>{d.cards=[];d.corps=[];d.slot=[];d.policy={...NO_POLICY}});
    G.players.forEach((p,i)=>{if(!o.keepDecks)p.deck=[];p.hand=[];p.discard=[];p.purged=[];p.classified=[];p.money=0;p.pop=0;p.vp=0;p.net=0;p.upHit=false;p.downHit=false;p.skipDiscard=false;p.vpStart=0;p.popStart=0;p.upop=0;p.bank=0;delete p.ai});
    if(n)G.districts[0].policy={...POLICIES.find(p=>p.id===n)};
    fillSlots();
  };
  PT.add=function(who,id,d,name,o={}){const c=mk(id,who);c.faceUp=!o.fd;if(o.votes)c.votes=o.votes;if(o.sil)c.silenced=true;if(o.keep)c.keep=true;if(o.entX)c.entX=o.entX;if(o.played!=null)c.played=o.played;if(o.acts){c.acts=o.acts;c.activated=true}if(o.activated)c.activated=true;G.districts[d].cards.push(c);PT.tags[name]=c;return c};
  PT.put=function(who,zone,id,name){const c=mk(id,who);G.players[who][zone].push(c);PT.tags[name]=c;return c};
  PT.deck=function(who,ids){ids.slice().reverse().forEach((id,i)=>PT.put(who,'deck',id,'deck'+who+'_'+(ids.length-1-i)));}; // top first
  PT.snap=function(){const P=G.players;const L=l=>l.map(tg);return {money:P.map(p=>p.money),pop:P.map(p=>p.pop),vp:P.map(p=>p.vp),hand:P.map(p=>L(p.hand)),deck:P.map(p=>L(p.deck.slice().reverse())),discard:P.map(p=>L(p.discard)),purged:P.map(p=>L(p.purged)),classified:P.map(p=>L(p.classified)),d:G.districts.map(d=>L(d.cards)),slot:G.districts.map(d=>(d.slot||[]).length),corps:G.districts.map(d=>d.corps.length),ctl:G.districts.map((_,i)=>controller(i))}};
  PT.card=function(name){const c=PT.tags[name];if(!c)return null;const ip=inPlay(c);return {atk:ip&&isUnit(c)?atkOf(c):null,atkMod:c.atkMod||0,votes:c.votes,ent:ip?!!staysEntrenched(c):null,entX:c.entX||0,fac:ip?factionsOf(c):null,act:!!c.activated,acts:c.acts||0}};
  PT.settle=async function(){for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,10));if(!G.busy&&!G.pending.length)break}};
  // run an async scenario function by number; returns a plain observation
  PT.run=async function(fn){PT.q=[];try{return await fn()}catch(e){if(e==='STOP')return null;return {ERR:String(e&&e.stack||e).split('\n').slice(0,3).join(' | ')}}};
  window.step=function(mode,p,extra){PT.steps.push(mode+':'+p.idx);if(window.__stepStub)return Promise.resolve(window.__stepStub(mode,p,extra));if(mode==='lay')throw 'STOP';return Promise.resolve(null)};
  window.offerPolicy=async function(){};
}
const SRC=`(${install})()`;

// ---------------------------------------------------------------- scenarios (run in the page). Each returns plain JSON.
const SCEN=`(()=>{
const S={};
const ctl0=(o)=>{PT.add(0,'tfas',0,'U0')}; // gives player 0 control of District 0 (Attack 2 vs nothing)
// ---- every policy: what a corporation Activate gives, how the policy looks, how many shop cards it holds
S.base=async n=>{PT.reset(n);
  const D=G.districts[0];const out={html:policyHTML(D.policy),text:policyText(D.policy),yieldText:yieldText(D.policy),slot:(D.slot||[]).length};
  D.corps.push({kind:'corp',owner:0,val:1,used:false});PT.add(0,'tfas',1,'R1');PT.add(0,'tnon',1,'R2');
  const b=PT.snap(),v0=G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0),a0=PT.card('R1').atkMod;
  await corpActivate(G.players[0],D,D.corps[0]);await flushPending();
  const a=PT.snap();out.yield={money:a.money[0]-b.money[0],pop:a.pop[0]-b.pop[0],votes:G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0)-v0,atk:PT.card('R1').atkMod-a0};
  return out};
// ---- 2 start of turn: the player(s) with the most VP play an AI here
S.p2=async n=>{const res={};
  for(const [name,vp] of [['tie',[2,2]],['lead',[3,1]]]){
    PT.reset(n,{keepDecks:true});G.players.forEach(p=>p.deck=Array.from({length:10},()=>mk('voter',p.idx))); // the AI discards a card: a plain one, whatever the shuffle (Intern would pay $1)
    G.players[0].vp=vp[0];G.players[1].vp=vp[1];G.president=0;window.__stepStub=null;
    try{await playRound()}catch(e){if(e!=='STOP')throw e}
    const z=PT.snap();const tok=G.districts.map(d=>[0,1].map(i=>d.cards.filter(c=>c.owner===i&&c.id===(typeof TOKEN_ID!=='undefined'?TOKEN_ID:'ai')).length));
    res[name]={tokens:tok,pop:z.pop,money:z.money,hand:z.hand.map(h=>h.length),discard:z.discard.map(h=>h.length)}}
  return res};
// ---- 3 / 28 Entrench
S.ent=async n=>{PT.reset(n);PT.add(0,'tfor',0,'F1');PT.add(0,'tfor',0,'F2',{sil:true});PT.add(1,'tfas',0,'X');PT.add(0,'tfor',1,'F3');PT.add(0,'tfas',0,'K',{keep:true});PT.add(0,'tfas',1,'K1',{keep:true});PT.add(0,'tfor',0,'E',{entX:2});PT.add(0,'tfor',0,'FD',{fd:true});
  const o={};for(const k of ['F1','F2','X','F3','K','K1','E','FD'])o[k]=PT.card(k).ent;return o};
S.lizard=async n=>{PT.reset(n);PT.add(0,'lizard',0,'L0');PT.add(0,'lizard',1,'L1');return {L0:PT.card('L0').ent,L1:PT.card('L1').ent}};
// ---- 4 control: purge a card you control from play or discard
S.p4=async n=>{const res={};
  PT.reset(n);ctl0();PT.add(0,'tpro',1,'M1');PT.add(1,'tpro',1,'O1');PT.add(0,'tpro',1,'Mfd',{fd:true});PT.put(0,'discard','tnon','D1');PT.put(1,'discard','tnon','OD');PT.q=['D1'];
  await policyPhaseEnd();let c=PT.cands.find(c=>c.c.some(x=>typeof x==='string'&&x!=='None'));res.cands=c?c.c.filter(x=>typeof x==='string').sort():null;res.noneOffered=c?c.c.includes(null):null;res.after=PT.snap().purged;
  PT.reset(n);PT.add(0,'tfas',0,'U0');PT.add(1,'tfas',0,'U1');PT.put(0,'discard','tnon','D1');await policyPhaseEnd();res.noCtl=PT.snap().purged;res.noCtlPrompts=PT.cands.length;
  PT.reset(n);PT.add(1,'tfas',0,'U1');PT.put(0,'discard','tnon','D1');PT.put(1,'discard','tnon','OD');PT.q=['OD'];await policyPhaseEnd();res.oppCtl=PT.snap().purged;
  return res};
// ---- 5 / 6 held shop cards
S.slots=async n=>{const out={};
  PT.reset(n,{shopDeck:['voter','rally','hoa','protestor','intern']});out.slot=PT.snap().slot[0];out.slotIds=G.districts[0].slot.slice();
  // controller at this turn's election buys held cards in Buy, others never
  G.ctlTurn=[0,null,null];G.ui={mode:'buy',p:0};let hit=null;window.endStep=v=>{hit=v};G.players[0].money=9;slotClick(0,0);out.clickCtl=hit;hit=null;G.ui={mode:'buy',p:1};G.players[1].money=9;slotClick(0,0);out.clickOther=hit;
  G.ctlTurn=[null,null,null];G.ui={mode:'buy',p:0};hit=null;slotClick(0,0);out.clickNoCtl=hit;
  // the real Buy phase: president 1 so seat order starts with player 0; player 0 is the district's controller (G.ctlTurn)
  PT.reset(n,{shopDeck:['voter','rally','hoa','protestor','intern'],president:1});G.ctlTurn=[0,null,null];G.players[0].money=9;G.players[1].money=9;G.shop=[];
  window.__stepStub=(mode,p)=>{if(mode==='buy'&&!PT.bought&&G.districts[0].slot.length&&p.idx===0){PT.bought=1;return {d:0,i:0}}return null};PT.bought=0;
  const m0=G.players[0].money,id=G.districts[0].slot[0];await buyPhase();const z=PT.snap();out.buyPhase={bought:PT.bought,stepsFor:PT.steps.filter(s=>s.startsWith('buy')).join(','),moneyPaid:m0-z.money[0],slotAfter:z.slot[0],got:id?[z.deck[0].length,z.discard[0].length]:null};
  PT.reset(n,{shopDeck:['voter','rally','hoa','protestor','intern']});G.players[0].ai=makeAI('medium');G.players[0].money=9;G.ctlTurn=[0,null,null];G.shop=[];const ab=aiBuy(G.players[0]);out.aiBuy=ab&&typeof ab==='object'?[ab.d,ab.i]:ab;
  // replacing the policy trims / refills held cards (enact policy n over policy 6, then over none)
  return out};
S.p5=async n=>{const out={};
  for(const [name,id] of [['foreigner','intern'],['other','voter']]){PT.reset(n,{shopDeck:[id]});ctl0();const z0=PT.snap();await policyPhaseEnd();const z=PT.snap();out[name]={slot:[z0.slot[0],z.slot[0]],deck:z.deck[0].length-z0.deck[0].length,discard:z.discard[0].length-z0.discard[0].length,id:(z.deck[0].concat(z.discard[0])[0]||'').split('@')[0]}}
  PT.reset(n,{shopDeck:['voter']});await policyPhaseEnd();out.noCtl=PT.snap().slot[0];return out};
S.enactSlots=async n=>{PT.reset(0,{shopDeck:['voter','rally','hoa','protestor','intern']});const out={};G.policyDeck=[{...POLICIES.find(p=>p.id===n)}];
  await (async()=>{const c=G.players[0];await offerPolicyReal(c,0)})();out.slotAfterEnact=G.districts[0].slot.length;out.polId=G.districts[0].policy.id;
  G.policyDeck=[{...POLICIES.find(p=>p.id===1)}];await offerPolicyReal(G.players[0],0);out.slotAfterReplace=G.districts[0].slot.length;out.shopDiscard=G.shopDiscard.length;out.policyDiscard=G.policyDiscard.length;return out};
// ---- 7 / 9 / 17 played here
S.play=async n=>{PT.reset(n);const o={};
  const put=(who,id,d,name)=>{const c=mk(id,who);c.faceUp=true;G.districts[d].cards.push(c);PT.tags[name]=c;onPlayed(c,d);return c};
  const m0=G.players.map(p=>p.money);
  put(0,'tfas',0,'Fas0');put(0,'tpro',0,'Pro0');put(0,'tfor',0,'For0');put(0,'tcor',0,'Cor0');put(1,'tcor',0,'Cor1');put(0,'tnon',0,'Non0');put(0,'tfas',1,'Fas1');put(0,'tcor',1,'Cor2');
  for(const k of ['Fas0','Pro0','For0','Cor0','Cor1','Non0','Fas1','Cor2'])o[k]=PT.card(k).atk;
  o.money=G.players.map((p,i)=>p.money-m0[i]);o.atkMod={Fas0:PT.card('Fas0').atkMod,Pro0:PT.card('Pro0').atkMod,Fas1:PT.card('Fas1').atkMod};return o};
// ---- 8 Fascist cards here have Activate: purge a card you control here
S.p8=async n=>{PT.reset(n);const o={offered:{}};
  PT.add(0,'tfas',0,'F1');PT.add(0,'tpro',0,'M');PT.add(1,'tpro',0,'O');PT.add(0,'tpro',1,'Other');PT.add(0,'tfas',0,'FS',{sil:true});PT.add(0,'tfas',0,'FA',{activated:true});PT.add(1,'tfas',0,'FO');PT.add(0,'tfas',1,'F1b');
  const offers=async name=>{G.ui={mode:'activate',p:name==='FO'?1:0};PT.cands=[];PT.q=[x=>x.findIndex(l=>/^Close/.test(l))];inspect(PT.tags[name]);await PT.settle();const c=PT.cands[0];return !!(c&&c.t&&true)&&PT._labels};
  // labels of the inspector menu are not in cands (values only): read them through a wrapper
  const orig=window.choose;let labels=null;
  window.choose=function(t,options,opts){if(/^T /.test(strip(t))||true){labels=options.filter(x=>!x.disabled).map(x=>strip(x.label))}return orig(t,options,opts)};
  const has=async name=>{labels=null;G.ui={mode:'activate',p:PT.tags[name].owner};PT.q=[x=>x.findIndex(l=>/^Close/.test(l))];inspect(PT.tags[name]);await PT.settle();return !!(labels&&labels.some(l=>/purge a card you control here|grants|granted by/i.test(l)))};
  for(const k of ['F1','M','FS','FA','FO','F1b'])o.offered[k]=await has(k);
  o.actsLeft=hasActsLeft(G.players[0]);
  // use it
  labels=null;G.ui={mode:'activate',p:0};PT.q=[x=>x.findIndex(l=>/purge a card you control here|grants|granted by/i.test(l)),'M'];PT.cands=[];inspect(PT.tags.F1);await PT.settle();
  window.choose=orig;
  const pc=PT.cands.find(c=>c.card);o.cands=pc?pc.c.slice().sort():null;o.purged=PT.snap().purged;o.F1=PT.card('F1');o.afterOffered=null;
  return o};
const strip=s=>String(s==null?'':s).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/\\s+/g,' ').trim();
// ---- 10 votes here are not picked up
S.p10=async n=>{PT.reset(n);PT.add(0,'tfas',0,'A0',{votes:2});PT.add(1,'tfas',0,'B0',{votes:1});PT.add(0,'tpro',1,'A1',{votes:1});
  window.__stepStub=(mode,p,ex)=>mode==='vote'?{cand:p.idx,amt:0}:null;G.players.forEach(p=>p.pop=0);
  await election();const line=G.log.find(l=>/^Votes picked up/.test(l));
  return {line,A0:[PT.tags.A0.votes,!!PT.tags.A0.vSpent],B0:[PT.tags.B0.votes,!!PT.tags.B0.vSpent],A1:[PT.tags.A1.votes,!!PT.tags.A1.vSpent]}};
// ---- 11 / 26 who may play here
S.canPlay=async n=>{PT.reset(n);const o={};const p0=G.players[0],p1=G.players[1];
  o.start=[canPlayHere(p0,0),canPlayHere(p1,0),canPlayHere(p0,1)];
  PT.add(0,'tfas',0,'P0',{played:G.round});o.afterOwn=[canPlayHere(p0,0),canPlayHere(p1,0)];
  G.districts[0].cards[0].played=G.round-1;o.oldCard=[canPlayHere(p0,0)];
  PT.add(1,'tfas',0,'P1',{played:G.round});o.afterOpp=[canPlayHere(p0,0),canPlayHere(p1,0)];return o};
// ---- 12 Classified cards played here do not cost popularity
S.p12=async n=>{const o={};
  for(const [name,id,d] of [['negHere','tcon',0],['negOther','tcon',1],['posHere','tconp',0]]){PT.reset(n);const c=PT.put(0,'classified',id,'C');PT.q=[d];const p0=G.players[0].pop;await playClassified(G.players[0],c);o[name]=G.players[0].pop-p0}
  return o};
// ---- 13 cards here have the Conspiracy type as well
S.p13=async n=>{PT.reset(n);PT.add(0,'tfas',0,'A');PT.add(1,'tpro',0,'B');PT.add(0,'tfas',1,'C');PT.add(0,'tfas',0,'S',{sil:true});PT.put(0,'hand','tfas','H');
  const f=k=>PT.card(k).fac;return {A:f('A'),B:f('B'),C:f('C'),S:f('S'),hand:factionsOf(PT.tags.H)}};
// ---- 14 control: classify the top card of deck
S.p14=async n=>{const o={};
  PT.reset(n);ctl0();PT.deck(0,['tnon','tfor','tpro']);await policyPhaseEnd();let z=PT.snap();o.one={classified:z.classified[0],deckN:z.deck[0].length};
  PT.reset(n);ctl0();PT.deck(0,['tnon','tfor']);PT.put(0,'classified','tcon','K1');PT.put(0,'classified','tcon','K2');await policyPhaseEnd();z=PT.snap();o.full={classified:z.classified[0].length,deckN:z.deck[0].length};
  PT.reset(n);PT.add(1,'tfas',0,'U1');PT.deck(0,['tnon','tfor']);await policyPhaseEnd();z=PT.snap();o.oppCtl={classified:z.classified[0].length,deckN:z.deck[0].length};
  return o};
// ---- 15 least VP may activate a card here twice
S.p15=async n=>{const o={};const probe=async(vp,owner,label)=>{PT.reset(n);G.players[0].vp=vp[0];G.players[1].vp=vp[1];const c=PT.add(owner,'tact',0,'A');const c2=PT.add(owner,'tact',0,'A2');const here=PT.add(owner,'tnon',1,'B');
    G.phase='Activate';G.ui={mode:'activate',p:owner};const r={};const m0=G.players[owner].money;
    r.fresh=[!!canQuickAct(c),!!canQuickAct(c2)];await applyTool(c,'act');await flushPending();await applyTool(c2,'act');await flushPending();
    r.extraOffered=[!!canQuickAct(c),!!canQuickAct(c2)];
    // use the extra Activate on whichever card offers it, then check nothing more is offered anywhere
    const first=r.extraOffered[0]?c:r.extraOffered[1]?c2:null;if(first){await applyTool(first,'act');await flushPending()}
    r.afterExtra=[!!canQuickAct(c),!!canQuickAct(c2)];r.money=G.players[owner].money-m0;r.left=hasActsLeft(G.players[owner]);o[label]=r};
  await probe([0,3],0,'leastOwner');await probe([3,0],0,'notLeast');await probe([2,2],0,'tiedLeast');await probe([3,0],1,'oppLeast');
  // tied players each get their own single extra
  PT.reset(n);G.players[0].vp=2;G.players[1].vp=2;const t0=PT.add(0,'tact',0,'T0'),t1=PT.add(1,'tact',0,'T1');G.phase='Activate';G.ui={mode:'activate',p:0};await applyTool(t0,'act');o.tiedBoth=[!!canQuickAct(t0)];G.ui={mode:'activate',p:1};await applyTool(t1,'act');o.tiedBoth.push(!!canQuickAct(t1));
  PT.reset(n);G.players[0].vp=0;G.players[1].vp=3;const e=PT.add(0,'tact',1,'E');G.ui={mode:'activate',p:0};await applyTool(e,'act');o.otherDistrictAfter1=!!canQuickAct(e);return o};
// ---- 16 / 18 / 22 control gain  (vote on a card you control, popularity, money)
S.ctlGain=async n=>{const o={};PT.reset(n);ctl0();PT.add(0,'tnon',1,'R');const b=PT.snap(),v0=G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0);await policyPhaseEnd();const a=PT.snap();
  o.ctl={money:a.money[0]-b.money[0],pop:a.pop[0]-b.pop[0],votes:G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0)-v0,oppMoney:a.money[1]-b.money[1],oppPop:a.pop[1]-b.pop[1]};
  PT.reset(n);PT.add(1,'tfas',0,'U1');PT.add(0,'tnon',1,'R');const b2=PT.snap();await policyPhaseEnd();const a2=PT.snap();o.noCtl={money:a2.money.map((m,i)=>m-b2.money[i]),pop:a2.pop.map((m,i)=>m-b2.pop[i]),votes:G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0)};
  PT.reset(n);const b3=PT.snap();await policyPhaseEnd();const a3=PT.snap();o.nobody={money:a3.money.map((m,i)=>m-b3.money[i]),pop:a3.pop.map((m,i)=>m-b3.pop[i]),votes:G.districts.flatMap(d=>d.cards).reduce((s,c)=>s+c.votes,0)};return o};
// ---- 19 control by popularity
S.p19=async n=>{const o={};
  PT.reset(n);PT.add(0,'tfas',0,'A');PT.add(1,'tpro',0,'B');PT.add(1,'tconp',0,'B2');o.popWins=controller(0);   // A: Attack 2 pop 1; B: Attack 2 pop 1+2 -> B
  PT.reset(n);PT.add(0,'tfas',0,'A');PT.add(1,'tpro',0,'B');o.tie=controller(0);                              // pop 1 vs 1: nobody
  PT.reset(n);PT.add(0,'tnon',0,'A');PT.add(1,'tfas',0,'B',{fd:true});o.faceDown=controller(0);             // only face-up cards count; no Attack needed
  PT.reset(n);PT.add(0,'tnon',0,'A');PT.add(1,'tfas',1,'B');o.otherD=[controller(0),controller(1)];            // Attack-based elsewhere
  PT.reset(n);PT.add(0,'tfas',0,'A');PT.add(1,'tfor',0,'B');PT.add(1,'tfor',0,'B2');o.attackLoses=controller(0); // A pop1/atk2 vs B pop0+0 / atk 2: pop says A
  return o};
// ---- 20 cards here cannot be targeted
S.p20=async n=>{PT.reset(n);PT.add(0,'tfas',0,'H0');PT.add(1,'tfas',0,'H1');PT.add(0,'tfas',1,'V0');PT.add(1,'tfas',1,'V1');
  const o={};const r=await chooseCard('test',()=>true);const c=PT.cands[PT.cands.length-1];o.cands=c?c.c.sort():null;
  PT.reset(n);PT.add(0,'tfas',0,'H0');const r2=await placeAtk(G.players[0],1,'t');o.onlyHere=PT.card('H0').atkMod;
  PT.reset(n);PT.add(0,'tfas',0,'H0');PT.add(0,'tfas',1,'V0');await placeAtk(G.players[0],1,'t');o.withOther=[PT.card('H0').atkMod,PT.card('V0').atkMod];return o};
// ---- 21 no corporations can be created or sold here
S.p21=async n=>{PT.reset(n);const o={};createCorp(G.players[0],0);createCorp(G.players[1],0);o.d0=G.districts[0].corps.length;createCorp(G.players[0],1);createCorp(G.players[0],1);createCorp(G.players[0],1);createCorp(G.players[0],1);o.d1=G.districts[1].corps.length;
  const k=G.districts[1].corps[0];PT.cands=[];await moveCorpTo({p:G.players[0],card:mk('tfas',0)},{di:1,D:G.districts[1],k});const c=PT.cands.find(c=>c.district);o.moveTo=c?c.c:null;o.d0after=G.districts[0].corps.length;
  PT.reset(n);G.districts[2].corps.push({kind:'corp',owner:0,val:1,used:false});G.districts[1].corps.push({kind:'corp',owner:0,val:1,used:false});
  return o};
// ---- 23 start of election: swap a card here for the top of your deck
S.p23=async n=>{const o={};
  PT.reset(n);PT.add(0,'tfas',0,'A');PT.add(1,'tpro',0,'B');PT.add(1,'tfas',1,'B1');PT.deck(0,['tact2','tnon']);PT.deck(1,['tnon']);
  window.__stepStub=(mode,p,ex)=>mode==='vote'?{cand:p.idx,amt:0}:null;PT.q=[true,'A',false];G.players.forEach(p=>p.pop=0);
  const z0=PT.snap();await election();const z=PT.snap();
  const prompts=PT.cands.filter(c=>/swap/i.test(c.t)||c.card).map(c=>c.t.replace(/^.*?:\\s*/,'').slice(0,30));
  o.p0={inPlay:z.d[0].filter(t=>!/^T/.test(t)||true).slice(),deckTop:z.deck[0][0],handN:z.hand[0].length,pop:z.pop[0]-z0.pop[0],money:z.money[0]-z0.money[0],newActivated:PT.card('deck0_0').act,newFaceUp:PT.tags.deck0_0.faceUp};
  o.asked=PT.cands.filter(c=>c.c.includes(true)&&c.c.includes(false)&&/swap/i.test(c.t)).length;o.chosen=PT.cands.filter(c=>c.card).length;
  o.p1cardStays=z.d[0].includes('B');
  // nobody asked when you have no face-up card here or no deck
  PT.reset(n);PT.add(0,'tfas',0,'A',{fd:true});PT.deck(0,['tnon']);PT.add(1,'tfas',0,'B');G.players[1].deck=[];G.players[1].discard=[];PT.q=[];window.__stepStub=(mode,p)=>mode==='vote'?{cand:p.idx,amt:0}:null;await election();o.askedNone=PT.cands.filter(c=>c.c.includes(true)&&c.c.includes(false)&&/swap/i.test(c.t)).length;
  // no policy effect elsewhere: a card in District 1 is never offered
  PT.reset(n);PT.add(0,'tfas',1,'A1');PT.deck(0,['tnon']);window.__stepStub=(mode,p)=>mode==='vote'?{cand:p.idx,amt:0}:null;await election();o.askedElsewhere=PT.cands.filter(c=>c.c.includes(true)&&c.c.includes(false)&&/swap/i.test(c.t)).length;
  return o};
// ---- 24 players who do not control this District gain 1 $ (a card effect trigger "gain $" is not fired)
S.p24=async n=>{const o={};
  PT.reset(n);ctl0();PT.add(1,'to-the-moon',1,'Moon');const b=PT.snap();await policyPhaseEnd();let a=PT.snap();o.ctl=a.money.map((m,i)=>m-b.money[i]);
  PT.reset(n);PT.add(1,'tfas',0,'U1');const b2=PT.snap();await policyPhaseEnd();a=PT.snap();o.oppCtl=a.money.map((m,i)=>m-b2.money[i]);
  PT.reset(n);const b3=PT.snap();await policyPhaseEnd();a=PT.snap();o.nobody=a.money.map((m,i)=>m-b3.money[i]);return o};
// ---- 25 Phase end: the player with the least VP may choose a card here to gain Entrench 1
S.p25=async n=>{const o={};const entx=()=>['C1','C2','C3'].map(k=>PT.tags[k]?(PT.tags[k].entX||0):null);
  const mk3=()=>{PT.add(0,'tfas',0,'C1');PT.add(1,'tfas',0,'C2');PT.add(1,'tpro',1,'C3')};
  PT.reset(n);mk3();G.players[0].vp=0;G.players[1].vp=3;PT.q=['C2'];await policyPhaseEnd();o.least=entx();o.leastAsked=PT.cands.filter(c=>c.card).length;const cc=PT.cands.find(c=>c.card);o.leastCands=cc?cc.c.slice().sort():null;
  PT.reset(n);mk3();G.players[0].vp=2;G.players[1].vp=2;PT.q=['C1','C2'];await policyPhaseEnd();o.tied=entx();o.tiedAsked=PT.cands.filter(c=>c.card).length;
  PT.reset(n);mk3();G.players[0].vp=3;G.players[1].vp=1;PT.q=['none'];await policyPhaseEnd();o.none=entx();
  PT.reset(n);PT.add(1,'tpro',1,'C3');G.players[0].vp=0;await policyPhaseEnd();o.empty=PT.cands.filter(c=>c.card).length;
  PT.reset(n);PT.add(0,'tfas',0,'C1');G.players[0].vp=0;G.players[1].vp=3;PT.q=['C1'];await policyPhaseEnd();o.staysEnt=PT.card('C1').ent;
  return o};
// ---- 27 control: other Districts +1 Attack
S.p27=async n=>{const o={};PT.reset(n);ctl0();PT.add(0,'tfas',1,'U1');PT.add(0,'tpro',1,'U1b');PT.add(1,'tfas',1,'O1');PT.add(0,'tfas',2,'U2');PT.add(0,'tnon',2,'N2');PT.q=['U1b','U2'];
  await policyPhaseEnd();o.mods=['U0','U1','U1b','O1','U2','N2'].map(k=>PT.tags[k].atkMod);o.cands=PT.cands.filter(c=>c.card).map(c=>c.c.slice().sort());
  PT.reset(n);PT.add(1,'tfas',0,'U1');PT.add(0,'tfas',1,'U1b');await policyPhaseEnd();o.noCtl=PT.tags.U1b.atkMod;return o};
return S})()`;

// ---------------------------------------------------------------- expectations (from the policy text)
const POL=[null,
 'Corporate:2 No effect.','Foreigner startAI','Foreigner entrench','Foreigner control purge','Corporate hold1 free','Corporate hold2 buy','Corporate corpCash','Fascist activate purge','Fascist playAtk all','Fascist noVotePick','Fascist onePerTurn','Conspiracy classifiedFree','Conspiracy addConspiracy','Conspiracy control classify','Conspiracy twiceLeast','Conspiracy control vote','Progressive playAtk Progressive','Progressive control pop2','Progressive popControl','Progressive untargetable','Progressive noCorps','Corporate control money1','Corporate electionSwap','Foreigner othersGain','Foreigner phaseEndEntrench','Fascist noPlay','Fascist control otherAtk','Fascist loseEntrench'];
const FAC={Fascist:'atk',Foreigner:'money',Corporate:'money',Progressive:'pop',Conspiracy:'votes'};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function expect(n,O){ // returns list of failure strings
  const f=[];const chk=(label,got,want)=>{if(!eq(got,want))f.push(`${label}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`)};
  const fac=POL[n].split(' ')[0].replace(/:.*/,'');const b=O.base;
  // look + yield (all policies)
  const y=b.yield,want={money:0,pop:0,votes:0,atk:0};want[FAC[fac]]=fac==='Progressive'?2:1;if(n===1)want.money=2;chk('corporation Activate yield',y,want);
  chk('shop cards held',b.slot,n===5?1:n===6?2:0);
  if(!/<div class="polbox" style="background:#[0-9a-f]{6}"/.test(b.html))f.push('policy box not rendered');
  const e=O.extra;
  switch(n){
    case 2:chk('tied for most VP: both play an AI here (and nothing in other Districts)',e.p2.tie.tokens,[[1,1],[0,0],[0,0]]);chk('only the VP leader plays an AI',e.p2.lead.tokens,[[1,0],[0,0],[0,0]]);
      chk('AI costs 1 popularity, activates for $2 (discarding a card)',[e.p2.tie.pop,e.p2.tie.money,e.p2.lead.pop,e.p2.lead.money],[[-1,-1],[2,2],[-1,0],[2,0]]);break;
    case 3:chk('Foreigner cards here are Entrenched (not other factions, silenced, other Districts)',[e.ent.F1,e.ent.F2,e.ent.X,e.ent.F3],[true,false,false,false]);break;
    case 4:chk('choose from your cards in play and your discard (never opponents\' or face-down)',e.p4.cands,['D1','M1','U0']);chk('required: no Skip / None option (printed text has no "may")',e.p4.noneOffered,false);chk('purged',e.p4.after,[['D1'],[]]);chk('no controller: nothing',e.p4.noCtl,[[],[]]);chk('opponent controls: only their cards',e.p4.oppCtl,[[],['OD']]);break;
    case 5:chk('foreigner card bought free goes to discard; slot empties',e.p5.foreigner,{slot:[1,0],deck:0,discard:1,id:'intern'});chk('other card goes on top of deck',e.p5.other,{slot:[1,0],deck:1,discard:0,id:'voter'});chk('no controller: nobody takes it',e.p5.noCtl,1);
      chk('cannot be bought in Buy (free instead)',[e.slots.clickCtl,e.slots.clickOther,e.slots.buyPhase.bought],[null,null,0]);break;
    case 6:chk('holds 2',e.slots.slot,2);chk('controller at the election can buy',e.slots.clickCtl,{d:0,i:0});chk('other player cannot',e.slots.clickOther,null);chk('nobody controls: nobody buys',e.slots.clickNoCtl,null);
      chk('real Buy phase: controller buys a held card',[e.slots.buyPhase.bought,e.slots.buyPhase.stepsFor.startsWith('buy:0'),e.slots.buyPhase.slotAfter],[1,true,1]);break;
    case 7:chk('Corporate cards played here give 1$ (to their controller); nothing elsewhere or for other types',e.play.money,[1,1]);break;
    case 8:chk('Fascist cards (face-up, not silenced, unactivated, yours) can Activate: purge',e.p8.offered,{F1:true,M:false,FS:false,FA:false,FO:true,F1b:false});chk('purge candidates: your cards here',e.p8.cands,['F1','FA','FS','M']);chk('M purged, card activated',[e.p8.purged,e.p8.F1.act,e.p8.F1.acts],[[['M'],[]],true,1]);break;
    case 9:chk('every unit played here gains +1 Attack',[e.play.Fas0,e.play.Pro0,e.play.For0,e.play.Fas1],[3,3,2,2]);chk('non-units get nothing',[e.play.Cor0,e.play.Non0],[null,null]);break;
    case 10:chk('votes here stay on cards, others picked up',e.p10,{line:'Votes picked up: A 1, B 0.',A0:[2,false],B0:[1,false],A1:[0,true]});break;
    case 11:chk('one play a turn here',[e.canPlay.start,e.canPlay.afterOwn,e.canPlay.oldCard,e.canPlay.afterOpp],[[true,true,true],[false,true],[true],[true,false]]);break;
    case 12:chk('Classified card with a pop cost is free here; elsewhere it costs; positive pop still counts',e.p12,{negHere:0,negOther:-2,posHere:2});break;
    case 13:chk('cards here also Conspiracy (face-up in play only)',[e.p13.A.includes('Conspiracy'),e.p13.B.includes('Conspiracy'),e.p13.C.includes('Conspiracy'),e.p13.S.includes('Conspiracy'),e.p13.hand.includes('Conspiracy')],[true,true,false,true,false]);chk('keeps own types',e.p13.A.includes('Fascist'),true);break;
    case 14:chk('top card Classified',e.p14.one,{classified:['deck0_0'],deckN:2});chk('already 2 Classified: nothing',e.p14.full,{classified:2,deckN:2});chk('not controller: nothing',e.p14.oppCtl,{classified:0,deckN:2});break;
    case 15:{const x=e.p15;chk('least VP owner, 2 cards: extra offered on the cards, but only one is usable',[x.leastOwner.fresh,x.leastOwner.extraOffered],[[true,true],[true,true]]);chk('after using the extra: nothing more ($3 total, no Activates left)',[x.leastOwner.afterExtra,x.leastOwner.money,x.leastOwner.left],[[false,false],3,false]);
      chk('not the least: no extra',[x.notLeast.extraOffered,x.notLeast.money],[[false,false],2]);chk('tied for least: one extra',[x.tiedLeast.extraOffered,x.tiedLeast.afterExtra,x.tiedLeast.money],[[true,true],[false,false],3]);chk('opp least: their cards get one extra',[x.oppLeast.extraOffered,x.oppLeast.afterExtra,x.oppLeast.money],[[true,true],[false,false],3]);chk('each tied player has their own extra',x.tiedBoth,[true,true]);chk('only cards here',x.otherDistrictAfter1,false);break}
    case 16:chk('control: +1 vote on a card of yours',[e.ctlGain.ctl.votes,e.ctlGain.ctl.money,e.ctlGain.ctl.pop],[1,0,0]);chk('someone else controls: they get it',e.ctlGain.noCtl.votes,1);chk('nobody controls: nothing',e.ctlGain.nobody,{money:[0,0],pop:[0,0],votes:0});break;
    case 17:chk('Progressive units gain +1 (others do not)',[e.play.Pro0,e.play.Fas0,e.play.For0,e.play.Pro0],[3,2,1,3]);chk('only here',[e.play.Fas1],[2]);break;
    case 18:chk('control: +2 popularity',[e.ctlGain.ctl.pop,e.ctlGain.ctl.money,e.ctlGain.ctl.votes],[2,0,0]);chk('someone else controls: they get it',e.ctlGain.noCtl.pop,[0,2]);chk('nobody controls: nothing',e.ctlGain.nobody,{money:[0,0],pop:[0,0],votes:0});break;
    case 19:chk('control by popularity (not Attack); ties = nobody; face-down ignored; other Districts by Attack',[e.p19.popWins,e.p19.tie,e.p19.faceDown,e.p19.otherD,e.p19.attackLoses],[1,null,0,[0,1],0]);break;
    case 20:chk('cards here cannot be chosen',e.p20.cands.filter(x=>x==='H0'||x==='H1'),[]);chk('cards elsewhere can',[e.p20.cands.includes('V0'),e.p20.cands.includes('V1')],[true,true]);chk('Attack cannot go on a card here',[e.p20.onlyHere,e.p20.withOther],[0,[0,1]]);break;
    case 21:chk('no corporation here',e.p21.d0,0);chk('other Districts take up to 3',e.p21.d1,3);chk('a corporation cannot be moved here',e.p21.moveTo,[2]);break;
    case 22:chk('control: +$1',[e.ctlGain.ctl.money,e.ctlGain.ctl.pop,e.ctlGain.ctl.votes],[1,0,0]);chk('someone else controls: they get it',e.ctlGain.noCtl.money,[0,1]);chk('nobody controls: nothing',e.ctlGain.nobody,{money:[0,0],pop:[0,0],votes:0});break;
    case 23:chk('p0 swaps A for the top card: A on top of deck, new card here, face up and activated',[e.p23.p0.deckTop,e.p23.p0.newFaceUp,e.p23.p0.newActivated],['A',true,true]);chk('p0 effects ($1 from activation, +1 pop from the new card)',[e.p23.p0.money,e.p23.p0.pop],[1,1]);
      chk('asked once for the yes/no (only players with a card here and a deck), one card choice',[e.p23.asked,e.p23.chosen],[2,1]);chk('player who said No keeps card',e.p23.p1cardStays,true);chk('face-down card / empty deck: not asked',e.p23.askedNone,0);chk('cards in other Districts: not asked',e.p23.askedElsewhere,0);break;
    case 24:chk('player who does not control gains 1$ (no To the Moon trigger)',e.p24.ctl,[0,1]);chk('opponent controls: you gain',e.p24.oppCtl,[1,0]);chk('nobody controls: both',e.p24.nobody,[1,1]);break;
    case 25:chk('least VP chooses a card here: Entrench 1',e.p25.least,[0,1,0]);chk('choice among all cards here',[e.p25.leastAsked,e.p25.leastCands],[1,['C1','C2']]);chk('tied: both choose',[e.p25.tied,e.p25.tiedAsked],[[1,1,0],2]);chk('None allowed',e.p25.none,[0,0,0]);chk('empty District: nobody asked',e.p25.empty,0);chk('Entrench 1 keeps the card',e.p25.staysEnt,true);break;
    case 26:chk('cards can not be played here',[e.canPlay.start,e.canPlay.afterOwn],[[false,false,true],[false,false]]);break;
    case 27:chk('control: +1 Attack on your chosen unit in each other District',e.p27.mods,[0,0,1,0,1,0]);chk('choices: your units in that District',e.p27.cands,[['U1','U1b'],['U2']]);chk('no control: nothing',e.p27.noCtl,0);break;
    case 28:chk('Entrench lost here (keep, Entrench X, printed)',[e.ent.K,e.ent.E,e.lizard.L0],[false,false,false]);chk('other Districts keep it',[e.ent.K1,e.lizard.L1],[true,true]);break;
  }
  return f}

// ---------------------------------------------------------------- run
(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'poltests-'));
  const build=d=>{const t=fs.mkdtempSync(path.join(os.tmpdir(),'poltests-'));for(const f of ['engine.js','ai.js','net.js','rl.js'])if(fs.existsSync(path.join(d,f)))fs.copyFileSync(path.join(d,f),path.join(t,f));fs.cpSync(path.join(d,'data'),path.join(t,'data'),{recursive:true});fs.copyFileSync(path.join(d,'core.js'),path.join(t,'core.js'));fs.writeFileSync(path.join(t,'race-prototype.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(d));for(const x of ['cards','icons','rl'])if(fs.existsSync(path.join(d,x)))fs.symlinkSync(path.join(d,x),path.join(t,x),'junction');return t};
  const runDir=async d=>{
    const t=build(d);const browser=await chromium.launch({executablePath:fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--no-sandbox','--allow-file-access-from-files']});
    const errs=[];let page;
    const mkPage=async()=>{if(page)try{await Promise.race([page.close(),new Promise(r=>setTimeout(r,3000))])}catch(e){}
      page=await browser.newPage({viewport:{width:1200,height:800}});page.on('pageerror',e=>errs.push(String(e.message).slice(0,160)));
      await page.addInitScript(()=>{let s=4242;Math.random=function(){s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}});
      await page.goto('file://'+path.join(t,'race-prototype.html'));await page.waitForFunction(()=>typeof newGame==='function'&&typeof makeAI==='function');
      await page.evaluate(SRC);await page.evaluate(`window.S=${SCEN};window.offerPolicyReal=offerPolicy_real;`.replace('offerPolicy_real','window.__offer')).catch(()=>{})};
    // offerPolicy is replaced by a no-op in the harness; keep the real one for the enact test
    const SRC2=SRC.replace("window.offerPolicy=async function(){};","window.__offer=offerPolicy;window.offerPolicyReal=offerPolicy;window.offerPolicy=async function(){};");
    const mkPage2=async()=>{if(page)try{await Promise.race([page.close(),new Promise(r=>setTimeout(r,3000))])}catch(e){}
      page=await browser.newPage({viewport:{width:1200,height:800}});page.on('pageerror',e=>errs.push(String(e.message).slice(0,160)));
      await page.addInitScript(()=>{let s=4242;Math.random=function(){s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}});
      await page.goto('file://'+path.join(t,'race-prototype.html'));await page.waitForFunction(()=>typeof newGame==='function'&&typeof makeAI==='function');
      await page.evaluate(SRC2);await page.evaluate(`window.S=${SCEN}`)};
    await mkPage2();
    const which={2:['p2'],3:['ent'],4:['p4'],5:['slots','p5'],6:['slots'],7:['play'],8:['p8'],9:['play'],10:['p10'],11:['canPlay'],12:['p12'],13:['p13'],14:['p14'],15:['p15'],16:['ctlGain'],17:['play'],18:['ctlGain'],19:['p19'],20:['p20'],21:['p21'],22:['ctlGain'],23:['p23'],24:['p24'],25:['p25'],26:['canPlay'],27:['p27'],28:['ent','lizard']};
    const out={};
    for(let n=1;n<=28;n++){
      const o={};const names=['base',...(which[n]||[])];
      for(const nm of names){
        let r;
        try{r=await Promise.race([page.evaluate(async([nm,n])=>await PT.run(()=>S[nm](n)),[nm,n]),new Promise(r=>setTimeout(()=>r({ERR:'TIMEOUT'}),15000))])}catch(e){r={ERR:'CRASH '+String(e.message).slice(0,80)}}
        if(r&&r.ERR==='TIMEOUT'||(r&&r.ERR&&/CRASH/.test(r.ERR))){await mkPage2()}
        o[nm]=r}
      // enact test (every policy)
      try{o.enact=await Promise.race([page.evaluate(async n=>await PT.run(()=>S.enactSlots(n)),n),new Promise(r=>setTimeout(()=>r({ERR:'TIMEOUT'}),15000))])}catch(e){o.enact={ERR:'CRASH'}}
      out[n]=o}
    // NO_POLICY look
    out.none=await page.evaluate(()=>({html:policyHTML(NO_POLICY),yield:yieldText(NO_POLICY),text:policyText(NO_POLICY)}));
    out.errors=errs;
    await browser.close();return out};
  const A=await runDir(dir);
  const shape=n=>{const o=A[n],x=o.base;const E={base:o.base,extra:{}};
    const m={ent:o.ent,lizard:o.lizard,p4:o.p4,p5:o.p5,slots:o.slots,play:o.play,p8:o.p8,p10:o.p10,canPlay:o.canPlay,p12:o.p12,p13:o.p13,p14:o.p14,p15:o.p15,ctlGain:o.ctlGain,p19:o.p19,p20:o.p20,p21:o.p21,p23:o.p23,p24:o.p24,p25:o.p25,p27:o.p27,p2:o.p2};
    for(const k in m)if(m[k]!==undefined)E.extra[k]=m[k];return E};
  if(arg('--compare')){
    const B=await runDir(path.resolve(arg('--compare')));let diff=0;
    for(let n=1;n<=28;n++)for(const k of Object.keys(A[n])){const a=JSON.stringify(A[n][k]),b=JSON.stringify(B[n][k]);if(a!==b){diff++;console.log(`DIFF policy ${n} ${k}\n  A: ${a.slice(0,400)}\n  B: ${b.slice(0,400)}`)}}
    console.log('NO_POLICY look same:',JSON.stringify(A.none)===JSON.stringify(B.none),'| observation groups that differ:',diff);return}
  let pass=0,fail=0;const rows=[];
  for(let n=1;n<=28;n++){
    const o=A[n];const errs=Object.entries(o).filter(([k,v])=>v&&v.ERR).map(([k,v])=>`${k}: ${v.ERR}`);
    let f;try{f=errs.length?errs:expect(n,shape(n))}catch(e){f=['expectation threw '+e.message]}
    // enact test: slots after enacting follow the policy
    if(!errs.length&&o.enact){const want=n===5?1:n===6?2:0;if(o.enact.slotAfterEnact!==want||o.enact.polId!==n||o.enact.slotAfterReplace!==0)f.push('enact: '+JSON.stringify(o.enact))}
    if(f.length){fail++;rows.push(`FAIL policy ${n} (${POL[n]}):\n   - ${f.join('\n   - ')}`)}else{pass++;rows.push(`pass policy ${n} (${POL[n]})`)}}
  const none=A.none;const noneOk=none.yield==='—'&&/No policy yet\./.test(none.html)&&/background:#f1eee6/.test(none.html);
  console.log(rows.join('\n'));console.log(`NO_POLICY renders "No policy yet." with no yield: ${noneOk?'pass':'FAIL'}`);
  console.log(`policies: ${pass} pass, ${fail} fail (of 28) | page errors: ${A.errors.length}${A.errors.length?' '+A.errors.slice(0,3).join(' / '):''}`);
  if(arg('--json'))fs.writeFileSync(arg('--json'),JSON.stringify(A,null,1));
  process.exit(fail||!noneOk?1:0);
})();
