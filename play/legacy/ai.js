"use strict";
/* ============================================================
   AI PLAYERS + SELF-PLAY TRAINING
   An AI is a set of weights (how much it values Attack, votes,
   popularity, abilities, money...) plus a randomness level.
   Training: AIs with slightly different weights play each other;
   the winners' weights survive and get mutated again.
   ============================================================ */
const AI_KEY='race-ai-v9';
const W_DEFAULT={atk:1,vote:1.5,pop:0.3,act:0.8,persist:0.5,cost:0.25,buyMin:0.6,layMin:0.7,popFloor:-6,cls:0.4,grow:0.6,sellAt:3,local:0.7,yes:0.8,manipKeep:1.2,spread:0.4,bias:2,buyRate:1,buyMax:3,gOver:0.5,gPres:0.5,gShop:0.3,gLocal:0.5,sEco:0.4,sDef:0.4,sRush:0.4,syn:0.5,pairW:1,eff:0.6,build:0.5,threatW:0,tempoW:0,comboW:0,lookahead:0,vpPush:0,shopLookW:0,deckOrderW:0,corpW:0,extraVars:false,cv:{},fs:{}};
const W_RANGE={atk:[0,3],vote:[0,4],pop:[-1,1.5],act:[0,3],persist:[0,2],cost:[0,1],buyMin:[-1,3],layMin:[-1,3],popFloor:[-10,4],cls:[0,1],grow:[0,1],sellAt:[1,3],local:[0,1],yes:[0,1],manipKeep:[-1,4],spread:[0,1],bias:[0,6],buyRate:[0.2,1],buyMax:[1,4],gOver:[0,1],gPres:[0,1],gShop:[0,1],gLocal:[0,1],sEco:[0,1],sDef:[0,1],sRush:[0,1],syn:[0,2],pairW:[0,4],eff:[0,2],build:[0,2],threatW:[0,2],tempoW:[0,2],comboW:[0,2],lookahead:[0,2],vpPush:[0,2],shopLookW:[0,2],deckOrderW:[0,2],corpW:[0,2]};
const EXTRA_KEYS=['threatW','tempoW','comboW','lookahead','vpPush','shopLookW','deckOrderW','corpW'];
const FACS=['Progressive','Fascist','Foreigner','Corporate','Conspiracy','Citizen','Cabal','Parasite','Child'];
let AI_DATA=(()=>{try{return JSON.parse(localStorage.getItem(AI_KEY)||'null')}catch(e){return null}})()||(typeof AI_TRAINED!=='undefined'?AI_TRAINED:null)||{w:{...W_DEFAULT},card:{},gens:0,games:0};
const LEVELS={easy:{eps:0.45,trained:false},medium:{eps:0.15,trained:true},hard:{eps:0.02,trained:true,champ:true},overthrow:{eps:0.02,trained:true,style:'over'}};
function makeAI(level,w){const L=LEVELS[level]||LEVELS.medium;return {level,style:L.style,eps:L.eps,w:{...W_DEFAULT,...(w||(L.champ&&typeof AI_TRAINED!=='undefined'?AI_TRAINED.w:L.trained?AI_DATA.w:W_DEFAULT))},useBias:L.trained&&!w}}
const rand=a=>a[Math.floor(Math.random()*a.length)];
const isAI=p=>!!(p&&p.ai);
function decider(){if(!G)return null;if(G.actor!=null)return G.players[G.actor];if(G.ui&&G.ui.mode&&G.ui.mode!=='idle'&&G.ui.p!=null)return G.players[G.ui.p];return null}

/* ---------- evaluation ---------- */
function ownedFactions(p){if(p._ofR===G.round&&p._of)return p._of;const all=[...p.deck,...p.discard,...p.hand,...p.classified,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx)];const o={};all.forEach(c=>def(c).factions.forEach(f=>o[f]=(o[f]||0)+1));Object.keys(o).forEach(f=>o[f]/=Math.max(1,all.length));p._of=o;p._ofR=G.round;return o}
function ownedIds(p){if(p._oiR===G.round&&p._oi)return p._oi;const s=new Set([...p.deck,...p.discard,...p.hand,...p.classified,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx)].map(c=>c.id));p._oi=s;p._oiR=G.round;return s}
/* ---------- turn strategies ----------
   Each AI turn the AI picks one plan from the game state plus its own leanings (sEco/sDef/sRush genes):
   Economy: lay fewer cards, keep Classified cards, skip the President race, at most 1 local election,
            store votes on cards, buy more and purge weak starting cards.
   Defense: stop the leader scoring: push units into Districts the opponent holds to overthrow them.
   Rush:    go for VP now: lay everything, all votes to President, take every local election. */
const STRATS={eco:'Economy',def:'Defense',rush:'Rush'};
function pickStrat(p){
  if(p.stratR===G.round&&p.strat)return p.strat;
  if(p.ai.style==='over'){p.strat='def';p.stratR=G.round;return 'def'}const w=p.ai.w;const my=p.vp||0;const opp=Math.max(0,...G.players.filter(q=>q!==p).map(q=>q.vp||0));
  const sc={eco:(w.sEco??0.4)+(G.round<=3?0.6:0)+(my<vpWin()*0.4?0.3:0)-my/vpWin(),
            def:(w.sDef??0.4)+(opp>=vpWin()*0.6?opp/vpWin()*1.5:0)+(opp-my>=2?0.4:0),
            rush:(w.sRush??0.4)+my/vpWin()*1.2+(G.round>=6?0.4:0)+(my>=vpWin()*0.8?1:0)};
  let best='eco',bs=-1e9;for(const k in sc){const v=sc[k]+(Math.random()-0.5)*p.ai.eps*2;if(v>bs){bs=v;best=k}}
  if(best!==p.strat&&!G.sim&&!G.campaign)log(`${p.name} plays for ${STRATS[best]} this turn.`);
  p.strat=best;p.stratR=G.round;return best}
function sMods(p){const w=p.ai.w;const m={popFloor:w.popFloor,layMin:w.layMin,cls:w.cls,gOver:w.gOver??0.5,gLocal:w.gLocal??0.5,gPres:w.gPres??0.5,buyMin:w.buyMin,buyMax:w.buyMax??3,buyRate:w.buyRate??1};
  const st=p.stratR===G.round?p.strat:null;
  if(st==='eco'){m.layMin+=0.6;m.cls=Math.max(m.cls,0.85);m.gPres*=0.2;m.gLocal=Math.max(m.gLocal,0.6);m.gOver*=0.6;m.buyMin-=0.6;m.buyMax+=1;m.buyRate=1}
  if(st==='def'){m.gOver=Math.min(1.5,m.gOver+0.7);m.layMin-=0.3}
  if(p.ai.style==='over'){m.gOver=1.5;m.gPres*=0.5;m.layMin-=0.6;m.popFloor=-10}
  if(st==='rush'){m.layMin-=1.5;m.cls*=0.3;m.gPres=Math.min(1,m.gPres+0.4);m.gLocal=1;m.buyMin+=0.6}
  return m}
/* ---------- keyword synergy ----------
   A card "makes" a keyword when its abilities cause it (purging, killing, corporations, Classified plays, money...)
   and "pays off" a keyword when it triggers from it. Buying a payoff is worth more with makers in the deck, and the reverse. */
const _syn={};
const synTags=id=>_syn[id]||(_syn[id]=cardSynergy(id));// {make,pay}: from the primitives' make tags and the trigger/event metadata (engine.js)
function synergy(id,p){const me=synTags(id);if(!me.make.size&&!me.pay.size)return 0;let n=0;
  for(const o of ownedIds(p)){if(o===id)continue;const t=synTags(o);for(const k of me.pay)if(t.make.has(k)){n++;break}for(const k of me.make)if(t.pay.has(k)){n++;break}}
  return Math.min(4,n)}
// Learned pair data: win rate of decks that held both bought cards, compared with the average bought card.
function pairScore(id,p){const P=AI_DATA.pair;if(!P||!G)return 0;let sum=0,cnt=0;
  for(const o of ownedIds(p)){if(o===id||STARTER_IDS.includes(o))continue;const s=P[id<o?id+'|'+o:o+'|'+id];if(s&&s[1]>=5){sum+=s[0]/s[1]-cardAvg();cnt++}}
  return cnt?sum/cnt*Math.min(1,cnt/2):0}
function randomPair(){const ids=shopIds().concat(STARTER_IDS);let a=rand(ids),b=rand(ids);while(b===a)b=rand(ids);return [a,b,+(0.5+Math.random()*2.5).toFixed(2)]}
// average win rate of bought cards: losers tend to own more cards, so this sits below 50% and is the fair baseline
function cardAvg(){if(AI_DATA._avg!=null)return AI_DATA._avg;let a=0,b=0;for(const [k,[w,n]] of Object.entries(AI_DATA.card||{})){if(STARTER_IDS.includes(k))continue;a+=w;b+=n}return AI_DATA._avg=b?a/b:0.5}
/* ---------- trading-card-game style card evaluation ----------
   1. Effect value: what each ability actually does (cards drawn, money, votes, Attack, removal...), scaled by how
      often its trigger fires (an Activate every turn beats a one-off "when bought").
   2. Conditions: an ability's "if" is weighted by how likely this deck meets it (faction counts use the deck's
      faction mix; "chooseOne"/District-dependent effects use the average or best option).
   3. Build-around: cards that reward a faction ("Progressives here gain...", "for each Fascist...") are worth more the
      more of that faction the deck holds, and a card of that faction is worth more when such payoffs are owned. */
let _effC={};
// Value of rule steps: each primitive step is worth its metadata weight (PRIM.x.ai.w, or the default of its category) times its amount.
function stepsValue(st,p,depth=0){let v=0;if(!st||depth>4)return 0;
  for(const s2 of st){if(!s2||!s2.a)continue;const qs=stepAI(s2);
    const br=qs.length?aiOf(qs[0].r,'branch'):null;
    if(br==='best'&&s2.options){v+=s2.options.map(o=>Math.max(0,stepsValue(o.do,p,depth+1))).sort((a,b)=>b-a).slice(0,s2.n||1).reduce((a,b)=>a+b,0);continue}
    if(br==='avg'){const o=['A','B','C'].map(k=>stepsValue(s2[k],p,depth+1));v+=o.reduce((a,b)=>a+b,0)/3+Math.max(...o)*0.2;continue}
    if(s2.do){v+=stepsValue(s2.do,p,depth+1)}
    let sv=0;for(const q of qs){const r=q.r;let b=q.w;const n=typeof r.n==='number'?r.n:(r.n?1.5:1);
      if(q.harm&&r.tgt&&r.tgt.owner==='me')b*=0.3;
      sv+=b*Math.min(Math.abs(n),5)}
    if(s2.if)sv*=condProb(s2.if,p);v+=sv}
  return v}
function facShare(p,f){if(!G||!p)return 0.2;const o=ownedFactions(p);return o[f]||0}
// Chance that a condition holds, from its expression (old spellings are converted with toExpr): faction counts use the deck's faction mix.
const exprHas=(e,path)=>e&&typeof e==='object'&&(e.v===path||Object.values(e).some(x=>exprHas(x,path)));
function condProb(k,p){if(!k)return 1;const e=toExpr(k);if(e==null||typeof e!=='object')return 0.6;
  if(e.v==='did')return 0.85;
  if(e.cmp){const a=e.cmp[0];if(a&&a.count){const f=a.count.faction||a.count.notFaction;if(f){const need=Math.max(1,+e.cmp[2]||1);return Math.max(0.1,Math.min(1,facShare(p,f)*5/need))}return 0.6}}
  if(e.fac)return 0.5;
  if(e.not!==undefined)return 0.6;
  if(exprHas(e,'here.ctl'))return 0.5;
  return 0.6}
function effValue(id,p){const r=(CARDS[id]&&CARDS[id].rule)||{abilities:[]};let v=0;
  for(const a of r.abilities||[]){const t=TRIG_AI[a.on];const f=t?t.f:TRIG_AI_DEFAULT;if(!f)continue;if(a.on==='replace'&&a.may)continue;let av=a.on==='replace'?0:stepsValue(a.do,p);if(a.if)av*=condProb(a.if,p);if(t&&t.flat)av+=1;v+=f*av}
  return Math.max(-2,Math.min(8,v))}
function facRefs(id){return _effC[id]||(_effC[id]=ruleFactions(id))}
function buildBonus(id,p){if(!G||!p)return 0;const d=CARDS[id];let v=0;
  // this card rewards a faction: worth more the more of it we own
  for(const f of facRefs(id))if(!d.factions.includes(f)||facRefs(id).size>0)v+=Math.min(2,(facShare(p,f)-0.15)*6);
  // this card enables payoffs we own
  let n=0;for(const o of ownedIds(p)){if(o===id)continue;for(const f of d.factions)if(facRefs(o).has(f)){n++;break}}
  return v+Math.min(3,n*0.6)}
// Situational tags for a card given the current board, score, and deck composition.
function playerSituations(p){
  if(!G)return ['mid','tied','noCtl'];
  const VW=Math.max(1,vpWin());let maxOpp=0,ctl=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p&&q.vp>maxOpp)maxOpp=q.vp}
  for(let d=0;d<G.districts.length;d++)if(controller(d)===p.idx)ctl++;
  const tags=[G.round<=3?'early':(G.round>=6||maxOpp>=VW*0.65?'late':'mid'),p.vp>maxOpp?'ahead':(p.vp<maxOpp?'behind':'tied'),ctl>0?'ctl':'noCtl'];
  if(G.districts.some(D=>D.policy&&D.policy.popControl))tags.push('pol:pop');
  if(G.districts.some(D=>D.policy&&!D.policy.noCorps))tags.push('pol:corp');
  return tags;
}
function cardSituations(id,p){
  const tags=playerSituations(p);const d=CARDS[id];if(!d||!G)return tags;
  const mine=ownedFactions(p);let matched=false;
  for(const f of d.factions||[])if((mine[f]||0)>=0.15){tags.push('fac:'+f);matched=true}
  if(!matched&&(d.factions||[]).length)tags.push('nofac');
  return tags;
}
function liveSituationalFit(id,p,tags){
  const d=CARDS[id];if(!d||!G)return 0;const r=d.rule||{abilities:[]};
  const a=typeof d.atk==='number'?d.atk:(d.atk==='*'?1.5:0),vts=r.votes||0,t=_ruleTags({id});
  let s=0;
  if(tags.includes('behind')||tags.includes('noCtl')){s+=0.10*a;if(t&&t.disrupt)s+=0.30}
  if(tags.includes('ctl')||tags.includes('late')||tags.includes('ahead')){s+=0.22*vts;if(r.entrenched||r.entX)s+=0.18}
  if(tags.includes('early')){if(t&&(t.corp||t.vpPlus))s+=0.20;if((d.cost||0)<=2)s+=0.08}
  if(tags.includes('pol:pop'))s+=Math.max(-0.25,Math.min(0.35,(d.pop||0)*0.15));
  if(tags.some(x=>x.startsWith('fac:')))s+=0.22;else if(tags.includes('nofac'))s-=0.10;
  return s;
}
function stateWinProb(p){
  if(typeof RL!=='undefined'&&RL.net&&RL.net.V1&&typeof rlWP==='function'&&typeof rlState==='function')return rlWP(RL.net,rlState(p));
  if(!G)return 0.5;
  const VW=Math.max(1,vpWin());let maxOpp=0,myCtl=0,oppCtl=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p&&q.vp>maxOpp)maxOpp=q.vp}
  for(let d=0;d<G.districts.length;d++){const c=controller(d);if(c===p.idx)myCtl++;else if(c!=null)oppCtl++}
  return Math.max(0,Math.min(1,0.5+0.45*((p.vp-maxOpp)/VW)+0.12*(myCtl-oppCtl)));
}
function situationalCardBias(id,p){
  const tags=cardSituations(id,p);let sum=0,wt=0;
  const sc=AI_DATA.sitCard&&AI_DATA.sitCard[id],sb=AI_DATA.sitBase||{};
  if(sc)for(const tag of tags){
    const rec=sc[tag];if(!rec||rec[1]<4)continue;
    const br=sb[tag],base=(br&&br[1]>=10)?(br[0]/br[1]):0.5;
    const c=Math.min(1,rec[1]/12);
    sum+=(rec[0]/rec[1]-base)*c;wt+=c;
  }
  const histLift=wt?sum/wt:0;
  const wc=AI_DATA.wpaCard&&AI_DATA.wpaCard[id];
  const wpaLift=(wc&&wc[1]>=4)?Math.max(-0.35,Math.min(0.35,(wc[0]/wc[1])*Math.min(1,wc[1]/10))):0;
  let pairWpaLift=0,pwN=0;
  const wpMap=AI_DATA.wpaPair;
  if(wpMap&&G){
    for(const o of ownedIds(p)){
      if(o===id||STARTER_IDS.includes(o))continue;
      const rec=wpMap[id<o?id+'|'+o:o+'|'+id];
      if(rec&&rec[1]>=3){pairWpaLift+=Math.max(-0.35,Math.min(0.35,rec[0]/rec[1]));pwN++}
    }
  }
  const companionLift=pwN?pairWpaLift/pwN:0;
  return histLift*0.60+wpaLift*0.50+companionLift*0.40+liveSituationalFit(id,p,tags)*0.30;
}
function recordBuySit(p,id){
  if(!G||!p||!id||STARTER_IDS.includes(id))return;
  const map=p._sitSeen||(p._sitSeen={});
  const s=map[id]||(map[id]=new Set());
  for(const tag of cardSituations(id,p))s.add(tag);
  const wpm=p._wpAtBuy||(p._wpAtBuy={});
  if(wpm[id]==null)wpm[id]=stateWinProb(p);
}
function cardValue(id,p){
  const d=CARDS[id];const w=p.ai.w;const r=d.rule||{abilities:[]};
  const ovr=p.ai.style==='over';const a0=typeof d.atk==='number'?d.atk:(d.atk==='*'?1.5:0);
  // Overthrow plan: popularity doesn't matter, and high-Attack cards that cost popularity are exactly what it wants
  let v=w.atk*a0*(ovr?1.4:1)+w.vote*(r.votes||0)*(0.5+(w.gPres??0.5))+(ovr?(d.pop<0&&a0>=2?0.25*a0:0):popOff()?0:w.pop*d.pop);
  if(r.abilities.some(a=>(TRIG_AI[a.on]||{}).act))v+=w.act;
  if(r.abilities.some(a=>(TRIG_AI[a.on]||{}).passive&&!(a.on==='replace'&&a.may)))v+=w.persist;
  if(r.entrenched||r.entX)v+=0.3;
  if(w.cv&&w.cv[id])v+=w.cv[id];
  if(w.oneTrickCard){if(id===w.oneTrickCard)v+=2.5;else if(CARDS[w.oneTrickCard]&&(CARDS[w.oneTrickCard].factions||[]).some(f=>d.factions.includes(f)))v+=0.75}
  if(w.fs&&G){const mine=ownedFactions(p);for(const f of d.factions)v+=(w.fs[f]||0)*(mine[f]||0)*3}
  // favourite 2-card pairings: a card is worth more when you already own its partner (and a bit more in general)
  if(w.pairs&&w.pairs.length&&G){const own=ownedIds(p);for(const [a,b,pw] of w.pairs){if(id!==a&&id!==b)continue;const other=id===a?b:a;v+=own.has(other)?pw:pw*0.3}}
  if(!p.ai.noEff){v+=(w.eff??0.6)*effValue(id,p);if(G&&!STARTER_IDS.includes(id))v+=(w.build??0.5)*buildBonus(id,p)}
  if(G&&!STARTER_IDS.includes(id)){v+=(w.syn??0.5)*synergy(id,p)*0.5;v+=(w.pairW??1)*pairScore(id,p)*4}
  if(p.ai.useBias&&G&&!STARTER_IDS.includes(id))v+=w.bias*situationalCardBias(id,p);
  return v;
}
const strength=c=>(inPlay(c)?atkOf(c):(typeof def(c).atk==='number'?def(c).atk:0))+2*(inPlay(c)?votesOn(c):(def(c).rule.votes||0))+(def(c).act?1:0)+(staysEntrenched(c)?1:0);
function oppPow(d,pi){return Math.max(0,...G.players.filter(q=>q.idx!==pi).map(q=>power(d,q.idx)))}

/* ---------- hooks into the game's decision points ---------- */
const _choose=choose;
choose=function(title,options,opts){const p=decider();const desc=opts&&opts.ai;if(isAI(p)&&!(desc&&desc.kind==='human')){options=options.filter(o=>o.value!==BACK); // bots never take an Activate back
  let v=aiChoose(p,title,options,desc);if(v==null&&!options.some(o=>o.value==null)){const o=options.find(o=>!o.disabled);if(o)v=o.value}return Promise.resolve(v)}   // required prompt (no None option): a legal answer, always
  return _choose(title,options,opts)};
const _chooseCard=chooseCard;
chooseCard=async function(t,f,o){const p=decider();const pr=_chooseCard(t,f,o);if(isAI(p)&&G.target&&G.target.kind==='card'){const ok=[...G.target.ok].map(findCard).filter(Boolean);let v=aiPickCard(p,t,ok,G.target.optional,o&&o.ai);if(v==null&&!G.target.optional)v=ok[0];pickTarget(v)}return pr};
const _chooseDistrict=chooseDistrict;
chooseDistrict=function(t,f,ai){const p=decider();const pr=_chooseDistrict(t,f,ai);if(isAI(p)&&G.target&&G.target.kind==='district'){pickTarget(aiPickDistrict(p,t,[...G.target.ok],ai))}return pr};
const _handoff=handoff;
handoff=async function(p,msg){if(isAI(p)||G.sim){G.seat=p.idx;G.viewer=G.players.some(q=>!q.ai)?null:p.idx;render();return}return _handoff(p,msg)};
const _chooseKeep=chooseKeep;
chooseKeep=async function(p){if(!isAI(p))return _chooseKeep(p);return p.hand.filter(c=>cardValue(c.id,p)<p.ai.w.layMin+1)};
const _entrench=entrenchCheck;
entrenchCheck=async function(){if(G.players.every(q=>q.ai))return;return _entrench()};
for(const fn of ['popBonus','placeVotes','placeAtk','manipulate','offerPolicy','payBuyCost']){
  const orig=window[fn];window[fn]=async function(p,...a){const prev=G.actor;G.actor=p.idx;try{return await orig(p,...a)}finally{G.actor=prev}};
}
const _step=step;
step=function(mode,p,extra={}){if(!isAI(p)&&G.actor!=null&&isAI(G.players[G.actor]))G.actor=null;const pr=_step(mode,p,extra);if(isAI(p)){const g0=G,go=()=>G!==g0||!G||G.over?null:aiStep(mode,p).catch(e=>{console.error('AI error',e);if(G.ui.mode===mode)endStep(mode==='vote'?{cand:p.idx,amt:extra.fist||0}:null)});if(G.sim)Promise.resolve().then(go);else setTimeout(go,350)}return pr};
const pause=()=>G.sim?null:new Promise(r=>setTimeout(r,180));

/* ---------- choices ---------- */
// desc = the option descriptor the caller passes to choose() ({kind, harm, verb, ...}); titles are only for humans.
// A prompt without a descriptor (kind missing) gets the generic answer: booleans by the 'yes' weight, else the primary option.
function aiChoose(p,title,options,desc){
  const w=p.ai.w;const ok=options.filter(o=>!o.disabled);if(!ok.length)return options[0]&&options[0].value;
  if(Math.random()<p.ai.eps)return rand(ok).value;
  const vals=ok.map(o=>o.value);const kind=desc&&desc.kind;
  if(kind==='clsReveal'){const cs=vals.filter(v=>v&&v.uid);if(!cs.length)return null;
    if(p.ai.oldReveal){if(Math.random()<0.5)return null;cs.sort((a,b)=>cardValue(b.id,p)-cardValue(a.id,p));return cs[0]}
    return clsRevealPick(p,cs)}
  if(kind==='manipulate'){ // R4: one decision for all the revealed cards: answer {discard:[i],keep:[i top-first]} (i = position, 0 = top)
    const ids=desc.cards||(desc.card?[desc.card]:[]);const disc=[],keep=[];
    ids.forEach((id,i)=>{const d=id==='intern'&&(p.money>=1||G.shop.some(sid=>shopCost(sid)<=p.money))?true:!(cardValue(id,p)>=w.manipKeep);(d?disc:keep).push(i)});
    keep.sort((a,b)=>cardValue(ids[b],p)-cardValue(ids[a],p)||a-b);return {discard:disc,keep}}
  if(kind==='wager'){ // an auction: offer what the card is worth to the bot (at most 5), without going below its popularity floor
    const have=desc.res==='money'?p.money:p.pop-Math.max(w.popFloor??-6,-7);const worth=desc.card?Math.floor(cardValue(desc.card.id,p)-(w.layMin??0.7)):0;
    const n=Math.max(0,Math.min(Math.floor(have),worth,5,ok.length-1))||0;return ok[n].value}
  if(kind==='shopPlay'){let best=ok[0].value,bs=-1e9;ok.filter(o=>o.value!=null).forEach(o=>{const sc=cardValue(G.shop[o.value],p);if(sc>bs){bs=sc;best=o.value}});return best}
  if(kind==='activateWhich'){ // R10: which Activate of a card (played from another zone): the same step weights / target value the bots use to decide whether to activate
    let best=ok[0].value,bs=-1e9;ok.forEach((o,k)=>{const ab=desc.acts[k];const sc=aiAbilityScore(desc.card,ab,p);if(sc>bs){bs=sc;best=o.value}});return best}
  if(kind==='chooseOne'){
    const buyOpt=ok.find(o=>/buy a card/i.test(o.label));
    if(buyOpt){const hasRally=allInPlay().some(c=>c.owner===p.idx&&c.faceUp&&!c.activated&&!c.silenced&&c.id==='rally')||p.hand.some(c=>c.id==='rally');
      const aff=G.shop.filter((id,i)=>shopCost(id,i)<=p.money);
      if(aff.length&&(hasRally||aff.some(id=>cardValue(id,p)>=w.layMin+1)))return buyOpt.value}
  }
  if(kind==='voteSpend'){const loc=vals.find(v=>v&&v.loc!=null);if(p._locR!==G.round){p._locR=G.round;p._locN=0}
    /* a local election (1 VP now) always beats storing the votes */if(loc){p._locN++;return loc}const cs=vals.filter(v=>v&&v.uid);return cs.find(c=>staysEntrenched(c))||cs[0]||loc||null}
  if(kind==='policy'){
    const ds=vals.filter(v=>v>=0);if(!ds.length)return vals[0];
    const pol=desc&&desc.policy;const y=pol&&typeof PFAC!=='undefined'&&PFAC[pol.f]?PFAC[pol.f].yield:null;
    const yVal=y==='half'?2.2:y==='atk'?1.8:y==='money'?1.5:y==='pop'?1.2:0;
    const scoreD=d=>{const D=G.districts[d];const myC=D.corps.filter(k=>k.owner===p.idx).length,oppC=D.corps.length-myC;
      let sc=(controller(d)===p.idx?1.5:0)+(pol&&pol.noCorps?(oppC-myC)*2.5:(myC-oppC)*yVal);
      if(D.policy&&!D.policy.none){const oldY=PFAC[D.policy.f]?PFAC[D.policy.f].yield:null;
        if(oldY==='half'&&myC>oppC)sc-=1.8;if(D.policy.noCorps&&myC===0)sc+=1.0}
      return sc};
    ds.sort((a,b)=>scoreD(b)-scoreD(a));
    if(vals.includes(-1)&&scoreD(ds[0])<-0.5)return -1;
    return ds[0];
  }
  if(kind==='buy'){const m=sMods(p);const must=!vals.includes(null);const bc=p._buyR===G.round?p._buyN:0;if(!must&&(bc>=Math.round(m.buyMax)||Math.random()>m.buyRate))return null;let best=null,bs=-1e9;ok.forEach(o=>{if(o.value==null)return;const id=G.shop[o.value];const s=cardValue(id,p)-w.cost*C(id).cost;if(s>bs){bs=s;best=o.value}});if(must||bs>=m.buyMin){p._buyN=(p._buyR===G.round?p._buyN:0)+1;p._buyR=G.round;return best}return null}
  if(kind==='refresh'){let worst=null,ws=1e9;ok.filter(o=>o.value!=null).forEach(o=>{const s=cardValue(G.shop[o.value],p);if(s<ws){ws=s;worst=o.value}});return worst}
  // players: pick the leader when the effect hurts, ourselves otherwise
  if(kind==='player'||vals.some(v=>v&&v.hand&&v.idx!=null)){const ps=vals.filter(v=>v&&v.idx!=null);if(desc&&desc.harm){const o=ps.filter(q=>q!==p).sort((a,b)=>b.vp-a.vp);return o[0]||ps[0]}return ps.find(q=>q===p)||ps[0]}
  // cards in a list
  const cards=vals.filter(v=>v&&v.uid);
  if(cards.length){
    if(kind==='target'&&desc.verb==='purge'&&p.strat==='eco'&&p.stratR===G.round){const st=cards.filter(c=>c.owner===p.idx&&STARTER_IDS.includes(c.id)&&!inPlay(c)).sort((a,b)=>cardValue(a.id,p)-cardValue(b.id,p));if(st.length&&!cards.some(c=>c.owner!==p.idx))return st[0]}
    if(kind==='handCard'){const low=cards.slice().sort((a,b)=>cardValue(a.id,p)-cardValue(b.id,p))[0];return cardValue(low.id,p)<w.layMin+1.5?low:(vals.includes(null)?null:low)}
    return aiPickCard(p,title,cards,vals.includes(null),desc);
  }
  // Pay to stay Entrenched (Book Worm: purge a card from the discard): yes when the cheapest discard card is a starter or worth less than the card kept.
  if(kind==='entCost'){const junk=p.discard.filter(c=>c!==desc.card);return junk.some(c=>STARTER_IDS.includes(c.id)||cardValue(c.id,p)<cardValue(desc.card.id,p))}
  if(vals.every(v=>typeof v==='boolean'))return Math.random()<w.yes;
  const prim=ok.find(o=>o.primary),some=ok.filter(o=>o.value!=null);return (prim||rand(some.length?some:ok)).value;
}
const _dis={};
// A card disrupts when one of its steps hurts a card or player (silence, kill, purge, move, take control...): any primitive with harm metadata that is not an area effect.
function disrupts(c){const id=c.id;if(_dis[id]!=null)return _dis[id];const r=def(c).rule;
  return _dis[id]=!!r&&stepsOf((r.abilities||[]).flatMap(a=>a.do||[])).some(st=>stepAI(st).some(q=>q.harm&&!q.r.mass&&!q.r.eachOwner&&!q.r.give&&q.r.a!=='gain'))}
const _ruleTagCache=new WeakMap();
function _ruleTags(c){
  const r=def(c).rule;if(!r)return null;
  let t=_ruleTagCache.get(r);if(t!==undefined)return t;
  const js=JSON.stringify(r.abilities||[]);
  t={disrupt:disrupts(c),corp:/createCorp|growCorp|corp/.test(js),destroyCorp:/destroyCorp/.test(js),vpPlus:/createCorp|corp|draw|votes|vp/i.test(js)};
  _ruleTagCache.set(r,t);return t;
}
// Classified choice in context: surprise Attack that would flip a District an opponent holds, disruption with a good target
// now, and negative-popularity cards that would otherwise pull us under the +3 popularity threshold.
function clsCtx(c,p){let v=clsScore(c);const d0=def(c);const a=isUnit(c)&&typeof d0.atk==='number'?d0.atk:0;
  if(c.id==='silence'&&p.idx!==G.president)v+=3.0;
  if(c.id==='dark-money'&&(!p.upHit||p.pop>=-1))v+=2.8;
  if(a>0&&G.districts.some((_,d)=>controller(d)!=null&&controller(d)!==p.idx&&oppPow(d,p.idx)-power(d,p.idx)<a))v+=1.5;
  if(disrupts(c)){const ab=(d0.rule.abilities||[]).find(x=>x.on==='activate');const b=ab?bestTargetValue(c,p,ab):null;if(b!=null&&b>3)v+=1}
  if(!popOff()&&d0.pop<0&&!p.upHit&&p.ai.style!=='over'){const st=p.popStart??p.pop;const pos=p.hand.filter(x=>x!==c&&def(x).pop>0).reduce((s2,x)=>s2+def(x).pop,0);if((p.upop??p.pop)+pos>=st+3&&(p.upop??p.pop)+pos+d0.pop<st+3)v+=2}
  {const ev=p.ai&&p.ai.gene&&p.ai.gene.exploitCls?p.ai.gene.exploitCls:0;
    if(ev>0&&typeof oppPat==='function'){const ops=G.players.filter(q=>q!==p).map(q=>oppPat(q.idx)).filter(Boolean);
      const totL=ops.reduce((s,o)=>s+(o.layTot||0),0),totA=ops.reduce((s,o)=>s+(o.layAtk||0),0);
      if(totL>=3&&totA/totL>=0.6&&(disrupts(c)||a>=2))v+=1.2*ev}}
  if(cardValue(c.id,p)<p.ai.w.layMin&&!disrupts(c)&&!a)v-=1.5;
  return v}
// When to reveal a Classified card: hold it until revealing pays. Worth it now if a unit's Attack flips a District,
// if it can silence or move an opponent's card that is about to hit ours (that cancels the ability), or if a
// disruption card has a strong target. Late in the Activate phase (last player's step, or Phase End) smaller gains are enough.
function clsRevealValue(c,p){const d0=def(c);let v=0;
  const a=isUnit(c)&&typeof d0.atk==='number'?d0.atk:0;
  if(a>0)for(let d=0;d<G.districts.length;d++){if(!canPlayHere(p,d))continue;const mine=power(d,p.idx),opp=oppPow(d,p.idx);
    if(controller(d)!==p.idx&&opp-mine<a)v=Math.max(v,5+(G.districts.filter((_,i)=>controller(i)===p.idx).length>=1?1:0));
    else if(controller(d)===p.idx&&opp>=mine-1)v=Math.max(v,2.5)}
  const ab=(d0.rule.abilities||[]).find(x=>x.on==='activate');
  if(ab&&disrupts(c)){const b=bestTargetValue(c,p,ab);if(b!=null)v=Math.max(v,b*0.8);
    const top=(G.stack||[])[(G.stack||[]).length-1];if(top){const src=findCard(top.src);const hit=(top.tg||[]).map(findCard).filter(t=>t&&t.owner===p.idx);
      if(src&&src.owner!==p.idx&&hit.length)v=Math.max(v,3+hit.reduce((s2,t)=>s2+strength(t)*0.5+votesOn(t)*2,0))}}
  return v}
function clsLate(){if(G.phase==='Phase end')return true;if(G.phase!=='Activate'||!G.ui||G.ui.p==null)return false;const o=order(G.president);return o[o.length-1].idx===G.ui.p}
function clsRevealPick(p,cs){let best=null,bv=-1e9;for(const c of cs){const v=clsRevealValue(c,p);if(v>bv){bv=v;best=c}}
  const ev=p.ai&&p.ai.gene&&p.ai.gene.exploitCls?p.ai.gene.exploitCls:0;
  let thr=5;
  if(ev>0&&typeof oppPat==='function'){const ops=G.players.filter(q=>q!==p).map(q=>oppPat(q.idx)).filter(Boolean);
    const passive=ops.some(o=>(o.clsLaid||0)>=2&&(o.clsRev||0)===0);
    if(passive)thr=4.2}
  if(bv>=thr)return best;if(!clsLate())return null;
  if(bv>=1)return best;
  // late and nothing situational: play a card that has waited since an earlier turn rather than sit on it
  const old=cs.filter(c=>c.played!==G.round&&(c.__clsR??G.round)<G.round&&cardValue(c.id,p)>(p.ai.w.layMin||0));return old[0]||null}
function clsScore(c){const d=def(c);const a=typeof d.atk==='number'?d.atk:0;return (isUnit(c)?a:0)+(disrupts(c)?3:0)+(d.act?0.5:0)+(d.pop<0?0.5:0)}
// How much hurting an opponent's card helps: votes it holds, whether losing its Attack flips the District to us, plus its general value.
function denyValue(t,p){if(!inPlay(t))return strength(t);const d=districtOf(t);const a=isUnit(t)?atkOf(t):0;let v=strength(t)+votesOn(t)*2.5;
  const mine=power(d,p.idx),opp=power(d,t.owner);
  if(a>0&&controller(d)!==p.idx){if(mine>opp-a)v+=6;else if(mine>=opp-a)v+=3}else if(a>0&&controller(d)===t.owner)v+=1;
  return v}
// Cost to the AI of purging one of its own cards (negative = purging helps).
// Future board: a card worse than the deck's average makes future draws better when it's gone, and thin decks run out of plays.
// Current board: a card in play also takes its votes, its Attack (more if that flips a District it holds) and its value now.
function ownedAll(p){return [...p.deck,...p.discard,...p.hand,...p.classified,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx)]}
function deckAvg(p){const a=ownedAll(p);return a.length?a.reduce((s2,c)=>s2+cardValue(c.id,p),0)/a.length:0}
function purgeCost(c,p,avg){
  if(c.owner!==p.idx)return -denyValue(c,p);
  if(c.id==='intern')return -1.8-(G.shop.some(id=>shopCost(id)<=p.money)?1.0:0);
  const n=ownedAll(p).length;
  if(c.id==='ai'&&n>=9)return -1.4;
  if((c.id==='hoa'||c.id==='voter')&&n>=11)return -0.9;
  let v=cardValue(c.id,p)-(avg??deckAvg(p));
  if(n<=10)v+=(11-n)*0.8;
  if(def(c).rule&&(def(c).rule.votes||0)>=2)v+=1.5;
  if(staysEntrenched(c))v+=1.2;
  if(inPlay(c)&&c.faceUp){const d=districtOf(c);v+=votesOn(c)*2.5+strength(c)*0.5;const a=isUnit(c)?atkOf(c):0;
    if(a>0&&controller(d)===p.idx&&power(d,p.idx)-a<=oppPow(d,p.idx))v+=6}
  return v}
// Should the AI use this Activate? Abilities that only purge its own cards are used only when some purge helps.
const selfPurgeOnly=ab=>{const st=(ab&&ab.do)||[];return st.length>0&&st.every(s2=>{const qs=stepAI(s2);return qs.length>0&&qs.every(q=>q.make.includes('purge')&&q.r.tgt&&q.r.tgt.owner==='me')})};
// Targeted harmful abilities (silence, kill, purge, move...): worth using only if some legal target is worth hitting.
// Opponents' cards score by denyValue; our own cards count as a loss. Abilities that also do something else are always used.
function bestTargetValue(c,p,ab){
  const st=ab.do||[];let s0=null;for(const x of st){const q=stepAI(x).find(q=>harmTarget(q.r));if(q){s0=q.r;break}}if(!s0)return null;
  const x={p,card:c,d:districtOf(c)};let f;try{f=tgtFilter(x,s0.tgt)}catch(e){return null}
  const zs=zonesOf(s0.tgt);const pool=[];
  if(zs.includes('play'))G.districts.forEach(d=>d.cards.forEach(t=>{if(t!==c||!s0.tgt.notSelf)pool.push(t)}));
  for(const q of G.players){if(zs.includes('hand'))pool.push(...q.hand);if(zs.includes('discard'))pool.push(...q.discard);if(zs.includes('classified'))pool.push(...q.classified);if(zs.includes('deck'))pool.push(...q.deck)}
  const avg=deckAvg(p);let best=-1e9;const deny=aiOf(s0,'deny');
  for(const t of pool){let ok=false;try{ok=f(t)}catch(e){}if(!ok)continue;
    let v;if(deny==='silence'){v=silenceable(t)?(t.owner===p.idx?-2:denyValue(t,p)*0.6+(inPlay(t)&&!t.activated&&def(t).act?2:0)):-0.5}
    else v=t.owner===p.idx?-Math.max(0.5,purgeCost(t,p,avg)):denyValue(t,p);
    if(v>best)best=v}
  return best}
function aiAbilityScore(c,ab,p){if(ab.pay&&!canPay(p,ab.pay))return -1e9;let v=0;for(const x of ab.do||[])for(const q of stepAI(x)){v+=q.w-(q.suicide?100:0)-(q.harm&&!harmTarget(q.r)?1:0)}
  const b=bestTargetValue(c,p,ab);if(b!=null)v+=Math.max(-3,Math.min(3,b));return v}
function aiWantsActivate(c,p){
  if((def(c).rule.abilities||[]).some(a=>a.on==='activate'&&stepsOf(a.do).some(st=>stepAI(st).some(q=>q.suicide))))return false;/* an ability that loses the game */
  if(c.id==='silence'){const opp=allInPlay().some(t=>t.owner!==p.idx&&silenceable(t));if(!opp)return false}
  if(!p.ai.oldTgt){const ab0=(def(c).rule.abilities||[]).find(a=>a.on==='activate');
    if(ab0&&!selfPurgeOnly(ab0)&&(!ab0.if||cond(ab0.if,{p,card:c,d:districtOf(c)}))){
      const st=ab0.do||[];const other=st.filter(x=>!stepAI(x).every(q=>harmTarget(q.r)||q.r.tgt==='last'||q.r.tgt==='self'||(q.make.includes('purge')&&q.r.tgt==='self')));
      if(!other.length){const b=bestTargetValue(c,p,ab0);const thin=st.some(x=>stepAI(x).some(q=>q.make.includes('purge')&&q.r.tgt==='self'))?Math.max(0,-purgeCost(c,p)):0;if(b!=null)return b+thin>0}}}
  const ab=(def(c).rule.abilities||[]).find(a=>a.on==='activate');if(!ab||!selfPurgeOnly(ab))return true;
  if(ab.if&&!cond(ab.if,{p,card:c,d:districtOf(c)}))return true;
  const zs=zonesOf(stepAI(ab.do[0])[0].r.tgt),Z={play:G.districts.flatMap(d=>d.cards).filter(x=>x.owner===p.idx&&x.faceUp),hand:p.hand,discard:p.discard,deck:p.deck,classified:p.classified,top:p.deck.slice(-1)};
  const pool=zs.flatMap(z=>Z[z]||[]);if(!pool.length)return false;
  const avg=deckAvg(p);return Math.min(...pool.map(x=>purgeCost(x,p,avg)))<-0.3}
function aiPickCard(p,title,cards,optional,desc){
  if(!cards.length)return null;if(Math.random()<p.ai.eps)return rand(cards);
  const bad=!!(desc&&desc.harm);
  if(p.strat==='eco'&&p.stratR===G.round&&desc&&desc.verb==='purge'&&!cards.some(c=>c.owner!==p.idx)){const st=cards.filter(c=>c.owner===p.idx&&STARTER_IDS.includes(c.id)).sort((a,b)=>cardValue(a.id,p)-cardValue(b.id,p));if(st.length)return st[0]}
  const mine=cards.filter(c=>c.owner===p.idx),theirs=cards.filter(c=>c.owner!==p.idx);
  const by=(l,dir)=>l.slice().sort((a,b)=>dir*(strength(b)-strength(a)))[0];
  if(bad){if(theirs.length)return theirs.slice().sort((a,b)=>denyValue(b,p)-denyValue(a,p))[0];
    if(optional&&(desc&&desc.deny==='silence'||/silence/i.test(title)))return null;
    {const avg=deckAvg(p);const best=mine.slice().sort((a,b)=>purgeCost(a,p,avg)-purgeCost(b,p,avg))[0];if(optional&&purgeCost(best,p,avg)>0)return null;return best}
    if(optional)return null;return by(mine,-1)}
  if(mine.length&&/place .* vote/i.test(title)){
    const oppRem=G.players.some(q=>q!==p&&([...q.discard,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===q.idx&&c.faceUp)].some(disrupts)));
    if(oppRem)return mine.slice().sort((a,b)=>votesOn(a)-votesOn(b)||strength(b)-strength(a))[0];
  }
  if(mine.length)return by(mine,1);if(optional)return null;return by(theirs,-1);
}
function aiPickDistrict(p,title,ds,desc){
  if(Math.random()<p.ai.eps)return rand(ds);
  if(desc&&desc.harm){return ds.slice().sort((a,b)=>(oppPow(b,p.idx)-power(b,p.idx))-(oppPow(a,p.idx)-power(a,p.idx)))[0]}
  let best=ds[0],bs=-1e9;for(const d of ds){const gap=oppPow(d,p.idx)-power(d,p.idx);const s=(gap>=0?3-gap*0.5:1-p.ai.w.spread*Math.min(3,-gap))+Math.random()*0.3;if(s>bs){bs=s;best=d}}return best;
}

/* ---------- turn steps ---------- */
async function aiStep(mode,p){
  // an earlier AI step can still be finishing; never restore the actor to this AI, or a human step after it freezes
  const prev=G.actor===p.idx?null:G.actor;G.actor=p.idx;
  try{
    if(mode==='lay')await aiLay(p);
    else if(mode==='activate')await aiActivate(p);
    else if(mode==='vote'){const f=G.ui.fist||0;if(typeof isRL==='function'&&isRL(p)&&typeof rlVote==='function'){const amt=rlVote(p,f);G.actor=prev;endStep({cand:p.idx,amt});return}pickStrat(p);const w={...p.ai.w,...sMods(p)};let keep=0;{let gt=presCommit(p,f);if(gt!=null){if(f>=2&&typeof ismctsShouldRun==='function'&&ismctsShouldRun(p,'vote')&&typeof ismctsPickVote==='function')gt=ismctsPickVote(p,f,gt);G.actor=prev;endStep({cand:p.idx,amt:gt});return}}if(f>=2&&G.districts.some((_,i)=>controller(i)===p.idx)&&Math.random()<(w.gLocal??w.local))keep=localTotal(Math.max(1,Math.round(localMax(f,G.districts.length)*(w.gLocal??0.5)*(1-(w.gPres??0.5)*0.5))));G.actor=prev;endStep({cand:p.idx,amt:Math.max(0,f-keep)});return}
    else if(mode==='buy'){G.actor=prev;endStep(aiBuy(p));return}
  }finally{G.actor=prev}
  if(G.ui.mode===mode&&G.ui.p===p.idx)endStep();
}
// Extra-variable tactical summary: this-turn/next-turn VP paths, shop lookahead, deck order, opponents' buys, Districts & corps.
function extraBoardCtx(p){
  const VW=Math.max(1,vpWin());
  let leadOpp=0;const ctlCounts=G.players.map(()=>0);
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p&&q.vp>leadOpp)leadOpp=q.vp}
  leadOpp/=VW;
  for(let i=0;i<G.districts.length;i++){const c=controller(i);if(c!=null)ctlCounts[c]++}
  const myCtl=ctlCounts[p.idx],oppMaxCtl=Math.max(0,...ctlCounts.filter((_,i)=>i!==p.idx));
  const topDeck=p.deck.slice(-5),topFacs=new Set();
  for(let i=0;i<topDeck.length;i++){const fs=def(topDeck[i]).factions;if(fs)for(let j=0;j<fs.length;j++)topFacs.add(fs[j])}
  let oppBuyAtk=0,oppBuyVotes=0,oppBuyDisrupt=0,myCorps=0,oppCorps=0;
  const countOppCard=c=>{if(STARTER_IDS.includes(c.id))return;const d=def(c);oppBuyAtk+=typeof d.atk==='number'?d.atk:0;oppBuyVotes+=(d.rule&&d.rule.votes)||0;if(disrupts(c))oppBuyDisrupt++};
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q===p)continue;for(let j=0;j<q.discard.length;j++)countOppCard(q.discard[j])}
  const distYields=G.districts.map(D=>{const P=D.policy||{};const y=typeof PFAC!=='undefined'&&P.f&&PFAC[P.f]?PFAC[P.f].yield:null;
    let mc=0,oc=0;
    for(let j=0;j<D.cards.length;j++){const c=D.cards[j];if(c.faceUp&&c.owner!==p.idx)countOppCard(c)}
    for(let j=0;j<(D.corps||[]).length;j++){if(D.corps[j].owner===p.idx){myCorps++;mc++}else{oppCorps++;oc++}}
    return {P,y,corps:(D.corps||[]).length,myCorps:mc,oppCorps:oc}});
  // Best next-turn shop VP/power targets we can buy now vs if we hold 1 card (+$1)
  const shopPool=G.shop.slice();
  for(let d=0;d<G.districts.length;d++){const D=G.districts[d];if(D.policy&&D.policy.holdShop===2&&!D.policy.freeShop&&controller(d)===p.idx&&D.slot)shopPool.push(...D.slot)}
  let bestNow=0,bestPlus1=0;
  for(let i=0;i<shopPool.length;i++){const c=C(shopPool[i]);if(!c)continue;const t=_ruleTags({id:shopPool[i]});
    const nextVal=((c.rule&&c.rule.votes)||0)*1.6+(typeof c.atk==='number'?c.atk:0)*0.8+(t&&t.vpPlus?1.2:0)*(c.factions&&c.factions.includes('Foreigner')&&p.deck.length>=5?0.45:1.0);
    if(c.cost<=p.money)bestNow=Math.max(bestNow,nextVal);
    if(c.cost<=p.money+1)bestPlus1=Math.max(bestPlus1,nextVal);
  }
  return {VW,leadOpp,myCtl,oppMaxCtl,topDeck,topFacs,oppBuyAtk,oppBuyVotes,oppBuyDisrupt,myCorps,oppCorps,distYields,bestNow,bestPlus1,extraDrawMoney:Math.max(0,bestPlus1-bestNow)};
}
async function aiLay(p){
  pickStrat(p);const w={...p.ai.w,...sMods(p)};const plan=G.districts.map((_,d)=>power(d,p.idx));
  const ctx=w.extraVars?extraBoardCtx(p):null;
  const hand=p.hand.slice().sort((a,b)=>cardValue(b.id,p)-cardValue(a.id,p));let pop=p.pop;
  if(p.classified.length<2&&hand.length>2&&!(G.campaign&&!G.campaign.features.classified)){const best=hand.slice().sort((a,b)=>clsScore(b)-clsScore(a))[0];const sc=best?clsScore(best):0;
    // high-Attack and disruption cards (kill, purge, move, silence, take control...) make the best Classified surprises
    let c=(sc>=2&&Math.random()<Math.min(0.95,w.cls+0.35))||(sc>0&&Math.random()<w.cls)?best:null;
    if(!p.ai.oldCls){const b2=hand.slice().sort((x,y)=>clsCtx(y,p)-clsCtx(x,p))[0];c=b2&&clsCtx(b2,p)>=3.2-(w.cls??0.5)*1.5?b2:null}if(c){c.__clsR=G.round;G.ui.sel=c.uid;layTo('classified');hand.splice(hand.indexOf(c),1);await pause()}}
  // 1. decide which cards to lay where (nothing is laid yet)
  const want=[],held=[];
  const pickD=(c)=>{const vts=def(c).rule&&def(c).rule.votes||0;
    const ds=G.districts.map((_,i)=>i).filter(i=>canPlayHere(p,i));if(!ds.length)return null;
    const a=isUnit(c)?(typeof def(c).atk==='number'?def(c).atk:1):0;let best=ds[0],bs=-1e9;
    const t=ctx?_ruleTags(c):null;
    for(const d of ds){const gap=oppPow(d,p.idx)-plan[d];let s;
      if(a>0)s=(gap>=0&&a>gap?3:gap>=0?1-gap/(a+1):1-w.spread*Math.min(3,-gap));else s=plan[d]>=oppPow(d,p.idx)?1.5:0.5;
      const hold=plan[d]>=oppPow(d,p.idx);
      if(a>0&&gap>=0&&a>gap&&controller(d)!==p.idx)s+=(w.gOver??0.5)*2;   // overthrow: take districts you don't control
      if(hold)s+=(w.gLocal??0.5);                                          // local elections: build up districts you hold
      if(vts>0)s+=(w.gPres??0.5)*(hold?1.5:0.3);                           // president: put votes where they're safe
      if(p.idx!==G.president){                                             // going second: guarantee 1 district, get +3 pop / votes / econ
        const myCtl=G.districts.filter((_,i)=>controller(i)===p.idx).length;
        if(myCtl>=1&&!hold&&a>0&&gap>=a)s-=1.2;
        if(hold&&(vts>0||def(c).pop>0))s+=0.9;
      }
      if(ctx){
        const di=ctx.distYields[d],P=di.P,dCtl=controller(d),flips=gap>=0&&a>gap&&dCtl!==p.idx;
        if(P.popControl)s+=((def(c).pop||0)-(a>0?1.2:0))*1.2; // popControl rewards printed popularity, not Attack
        if(P.playAtk==='all'||(P.playAtk==='Progressive'&&def(c).factions.includes('Progressive')))s+=1.1;
        if(P.corpCash&&def(c).factions.includes('Corporate'))s+=0.8+(ctx.extraDrawMoney>0.8?0.7:0);
        if(P.foreignEntrench&&def(c).factions.includes('Foreigner'))s+=1.2;
        if(P.holdShop===2&&flips)s+=1.0*w.shopLookW;
        if(w.threatW&&((dCtl!=null&&dCtl!==p.idx&&flips)||(hold&&gap>-2&&ctx.oppBuyAtk>=6)))s+=w.threatW*1.5;
        if(w.lookahead&&(flips||(ctx.myCtl+1>=overthrowNeed(ctx.oppMaxCtl)&&flips)))s+=w.lookahead*(ctx.myCtl+1>=overthrowNeed(ctx.oppMaxCtl)?2.4:1.4);
        if(w.tempoW&&ctx.leadOpp>=0.65)s+=w.tempoW*ctx.leadOpp*(a>0&&gap>=0?1.2:0.5);
        if(w.comboW&&(G.districts[d].cards.some(x=>x.owner===p.idx&&def(x).factions.some(f=>def(c).factions.includes(f)))||def(c).factions.some(f=>ctx.topFacs.has(f))))s+=w.comboW*0.7;
        if(w.vpPush&&(p.vp>=ctx.VW*0.7||(dCtl===p.idx&&vts>0))&&(vts>0||flips))s+=w.vpPush*1.1;
        if(w.corpW&&t&&t.corp&&!P.noCorps&&di.corps<3)s+=w.corpW*(di.y==='half'||di.y==='atk'?1.5:0.8);
        if(w.corpW&&t&&t.destroyCorp&&di.oppCorps>0)s+=w.corpW*1.2;
      }
      s+=Math.random()*(0.3+p.ai.eps*3);if(s>bs){bs=s;best=d}}
    return {c,d:best,a}};
  for(const c of hand){
    if(c.id==='silence'&&p.idx!==G.president){held.push(c);continue}
    const vts=def(c).rule&&def(c).rule.votes||0;const v=cardValue(c.id,p);
    const shopHoldAdj=ctx&&w.shopLookW&&ctx.extraDrawMoney>=1.5&&v<w.layMin+1.2?0.8*w.shopLookW:0;
    if(Math.random()>=p.ai.eps&&v<w.layMin+(w.gShop??0)*1.5+shopHoldAdj-vts*(w.gPres??0)){held.push(c);continue}
    if(!popOff()&&def(c).pop<0&&pop+def(c).pop<w.popFloor){held.push(c);continue}
    const pk=pickD(c);if(!pk)break;want.push(pk);plan[pk.d]+=pk.a;pop+=def(c).pop}
  // 2. popularity thresholds: cards are revealed District by District in lay order, and reaching start+3 gives a vote,
  //    start-3 an Attack. Try keeping one card back or adding one held card, and keep the plan that scores best.
  if(!p.ai.oldLay&&!popOff()){
    const st=p.popStart??p.pop;let cur=p.upop??p.pop;const VUP=3,VDN=p.ai.style==='over'?3:1.5;
    const order=l=>l.slice().sort((x,y)=>x.d-y.d||(def(y.c).pop>0)-(def(x.c).pop>0));
    const score=l=>{let u=cur,up=!!p.upHit,dn=!!p.downHit,val=0;for(const x of order(l)){u+=def(x.c).pop;val+=cardValue(x.c.id,p)-w.layMin}
      // all cards reveal together: only the NET change after the whole batch counts, and it gives at most one bonus
      if(u>=st+3)up=true;else if(u<=st-3)dn=true;
      return val*0.5+(up&&!p.upHit?VUP:0)+(dn&&!p.downHit?VDN:0)+(p.ai.style==='over'?0:(u-cur)*0.15*(w.pop??1))};
    let bestL=want,bv=score(want);
    for(let k=0;k<want.length;k++){const l=want.filter((_,i)=>i!==k);const v2=score(l);if(v2>bv+0.2){bv=v2;bestL=l}}
    for(const c of held){if(!def(c).pop)continue;const pk=pickD(c);if(!pk)continue;const l=[...want,pk];const v2=score(l);if(v2>bv+0.2){bv=v2;bestL=l}}
    want.splice(0,want.length,...order(bestL));
  }
  // 3. lay them (positive-popularity cards first within a District, since reveals go in lay order)
  for(const {c,d} of want){if(!p.hand.includes(c))continue;G.ui.sel=c.uid;layTo(d);await pause()}
}
async function aiActivate(p){
  const w=p.ai.w;
  for(let guard=0;guard<30;guard++){
    if(await aiWinNow(p))return;
    const cs=G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx&&c.faceUp&&(!c.activated||ownLeftNow(c)||extraLeft(c)>0)&&!c.silenced&&def(c).act&&c.__skipR!==G.round&&actPayable(c,p));
    if(!cs.length)break;
    const isManip=c=>JSON.stringify((def(c).rule&&def(c).rule.abilities)||[]).includes('manipulate');
    const isPlayTop=c=>JSON.stringify((def(c).rule&&def(c).rule.abilities)||[]).includes('"top"');
    const manips=cs.filter(isManip);
    const pool=manips.length?manips:(cs.some(c=>!isPlayTop(c))?cs:cs);
    const c=manips.length?manips[0]:rand(pool);
    const pay=(def(c).rule.abilities.find(a=>a.on==='activate'&&a.pay)||{}).pay;
    if(pay&&((pay.pop&&p.pop-pay.pop<w.popFloor)||(pay.money&&p.money<pay.money))){c.__skipR=G.round;continue}
    if(!aiWantsActivate(c,p)){c.__skipR=G.round;continue}
    await applyTool(c,'act');await flushPending();await pause();if(G.over)return;
  }
  // abilities usable from hand / discard / purge pile / Classified
  for(const c of [...p.hand,...p.discard,...p.purged,...p.classified])if(canZoneAct(c,p)){const a=zoneActs(c).find(a=>zoneActOK(c,a,p));if(a){await useZoneAct(c,a,p);await flushPending();await pause();if(G.over)return}}
  // corporations: Activate each for its District's resource
  for(const D of G.districts)for(const k of D.corps.slice())if(k.owner===p.idx&&!k.used&&D.corps.includes(k)){await aiCorpActivate(p,D,k);await pause();if(G.over)return}
}
// A corporation's one Activate: a granted plain card draw beats its District's resource; every other granted ability is left alone.
async function aiCorpActivate(p,D,k){const g=grantedActs([D.policy.f]).find(([s,a])=>a.do.length===1&&a.do[0].a==='draw');if(g)await corpGrant(p,D,k,g);else await corpActivate(p,D,k)}
function aiBuy(p){
  if(G.sandbox){const n=p._sbR===G.round?p._sbN:0;if(n>=Math.max(1,Math.round(sMods(p).buyMax)))return null;p._sbR=G.round;p._sbN=n+1}
  const w={...p.ai.w,...sMods(p)};let best=null,bs=-1e9;
  const ctx=w.extraVars?extraBoardCtx(p):null;
  const scoreShop=(id,cost)=>{let s=cardValue(id,p)-w.cost*cost+(Math.random()-0.5)*p.ai.eps*4;
    if(ctx){const c=C(id),fs=c.factions||[],r=c.rule||{},vts=r.votes||0,atk=typeof c.atk==='number'?c.atk:0;
      const isFor=fs.includes('Foreigner'),drawNow=!isFor||p.deck.length<5;
      if(w.comboW)s+=w.comboW*synergy(id,p)*0.4+(fs.some(f=>ctx.topFacs.has(f))?w.comboW*0.5:0);
      if(w.tempoW&&ctx.leadOpp>=0.7&&atk>0)s+=w.tempoW*0.8;
      if(w.vpPush&&(p.vp>=ctx.VW*0.65||vts>0))s+=w.vpPush*(vts*0.6+(atk>=2?0.3:0));
      if(w.shopLookW)s+=w.shopLookW*((drawNow?1.0:0.4)*(vts*0.7+((r.entrenched||r.entX)?0.6:0)+(atk>=2?0.35:0)));
      if(w.deckOrderW){if(!isFor)s+=w.deckOrderW*(vts>0||atk>=2?0.55:0.2);else if(p.deck.length>=6)s-=w.deckOrderW*0.35;
        if(ctx.oppBuyVotes>=4&&atk>0)s+=w.deckOrderW*0.45;if(ctx.oppBuyAtk>=6&&vts>0)s+=w.deckOrderW*0.35}
      if(w.corpW){const t=_ruleTags({id});if(t&&t.corp&&ctx.distYields.some(d=>!d.P.noCorps&&d.corps<3&&d.y))s+=w.corpW*0.9}
    }
    return s};
  G.shop.forEach((id,i)=>{if(shopCost(id,i)>p.money||(p._nbR===G.round&&(p._noBuy||[]).includes(id)))return;const s=scoreShop(id,shopCost(id,i));if(s>bs){bs=s;best=i}});
  // held shop cards in a "Holds 2 shop cards" District this player controls
  G.districts.forEach((D,d)=>{if(!slotRule(d).buy||slotCtl(d)!==p.idx)return;(D.slot||[]).forEach((id,i)=>{if(C(id).cost>p.money||(p._nbR===G.round&&(p._noBuy||[]).includes(id)))return;const s=scoreShop(id,C(id).cost);if(s>bs){bs=s;best={d,i}}})});
  if(best!=null&&bs>=w.buyMin){const boughtId=typeof best==='number'?G.shop[best]:G.districts[best.d].slot[best.i];recordBuySit(p,boughtId);return best}
  return null;
}

/* ---------- self-play ---------- */
function simGame(ais,pool='auto',vp){
  return new Promise(res=>{
    const names=ais.map((_,i)=>'AI '+(i+1));
    let done=false,ht=null;
    newGame(names,false,{ai:ais,pool,vp,sim:true,onOver:best=>{if(done)return;done=true;if(ht)clearTimeout(ht);const g=G;setTimeout(()=>res({winner:best?best.idx:null,players:g.players,inPlay:g.districts.flatMap(d=>d.cards)}),0)}});
    const g0=G;ht=setTimeout(()=>{if(done)return;done=true;g0.over=true;simGame.hangs=(simGame.hangs||0)+1;res({winner:null,players:g0.players,hung:true})},15000);
  });
}
/* ---------- genetic training ----------
   A genome = global weights + a value for individual cards (cv) + how much it likes
   building around each faction (fs) + how often / how many cards it buys.
   Each generation every AI plays every other. AIs that win nothing are dropped and
   don't pass on their genes. Winners breed (children mix genes from two winning parents,
   with small mutations), the best few survive unchanged, and some brand-new random
   strategies join each generation. */
const shopIds=()=>Object.keys(CARDS).filter(k=>!STARTER_IDS.includes(k)&&k!=='card-back'&&!CARDS[k].token&&!CARDS[k].campaign&&!CARDS[k].retired);
const clampK=(k,v)=>{const [lo,hi]=W_RANGE[k];return Math.min(hi,Math.max(lo,v))};
const randIn=([lo,hi])=>lo+Math.random()*(hi-lo);
function normG(w){const o={...W_DEFAULT,...w,cv:{...(w&&w.cv||{})},fs:{...(w&&w.fs||{})},pairs:((w&&w.pairs)||[]).map(q=>q.slice())};o.extraVars=!!(w&&w.extraVars);return o}
function randomGenome(extra=false){const o={...W_DEFAULT,extraVars:!!extra};for(const k of Object.keys(W_RANGE)){if(!extra&&EXTRA_KEYS.includes(k))continue;o[k]=randIn(W_RANGE[k])}
  o.cv={};const ids=shopIds();for(let i=0;i<30;i++){const id=rand(ids);o.cv[id]=+(Math.random()*4-2).toFixed(2)}
  o.fs={};FACS.forEach(f=>{if(Math.random()<0.5)o.fs[f]=+(Math.random()*4-2).toFixed(2)});
  o.pairs=Array.from({length:2+(Math.random()<0.5?1:0)},randomPair);return o}
// Create a random immigrant that inherits successful traits from winning genes when available.
function seededRandomGenome(elitePool,extraProb=0.25){
  if(!elitePool||!elitePool.length)return randomGenome(Math.random()<extraProb);
  const extraWinners=elitePool.filter(g=>g.extraVars);
  const useExtra=extraWinners.length?(Math.random()<Math.min(0.75,extraProb+0.25*extraWinners.length/elitePool.length)):(Math.random()<extraProb);
  const o=randomGenome(useExtra);
  const donor=rand(useExtra&&extraWinners.length?extraWinners:elitePool);
  for(const k of Object.keys(W_RANGE)){
    if(!useExtra&&EXTRA_KEYS.includes(k))continue;
    if(Math.random()<0.55)o[k]=clampK(k,(donor[k]??W_DEFAULT[k])+(Math.random()*2-1)*0.12*(W_RANGE[k][1]-W_RANGE[k][0]));
  }
  if(donor.pairs&&donor.pairs.length&&Math.random()<0.5)o.pairs=donor.pairs.slice(0,2).map(q=>q.slice());
  return o;
}
function mutate(w,s){const o=normG(w);if(Math.random()<0.10)o.extraVars=!o.extraVars;
  for(const k of Object.keys(W_RANGE)){if(!o.extraVars&&EXTRA_KEYS.includes(k))continue;if(Math.random()<0.3){const [lo,hi]=W_RANGE[k];o[k]=clampK(k,(o[k]||0)+(Math.random()*2-1)*s*(hi-lo))}}
  const ids=shopIds();for(let i=0;i<6;i++){const id=rand(ids);o.cv[id]=+Math.min(3,Math.max(-3,(o.cv[id]||0)+(Math.random()*2-1)*s*4)).toFixed(2)}
  FACS.forEach(f=>{if(Math.random()<0.2)o.fs[f]=+Math.min(2,Math.max(-2,(o.fs[f]||0)+(Math.random()*2-1)*s*3)).toFixed(2)});
  o.pairs=o.pairs.map(q=>q.slice());if(!o.pairs.length||Math.random()<0.15){const i=Math.floor(Math.random()*3);o.pairs[Math.min(i,o.pairs.length)]=randomPair()}o.pairs=o.pairs.slice(0,3);
  o.pairs.forEach(q=>{if(Math.random()<0.3)q[2]=+Math.min(3,Math.max(0,q[2]+(Math.random()*2-1)*s*3)).toFixed(2)});return o}
function crossover(a,b){a=normG(a);b=normG(b);const o={...W_DEFAULT,extraVars:a.extraVars&&b.extraVars?true:(a.extraVars||b.extraVars?Math.random()<0.5:false)};
  for(const k of Object.keys(W_RANGE))o[k]=Math.random()<0.5?a[k]:b[k];
  o.cv={};new Set([...Object.keys(a.cv),...Object.keys(b.cv)]).forEach(id=>{const src=Math.random()<0.5?a:b;if(src.cv[id]!=null)o.cv[id]=src.cv[id]});
  o.fs={};FACS.forEach(f=>{const src=Math.random()<0.5?a:b;if(src.fs[f]!=null)o.fs[f]=src.fs[f]});
  o.pairs=shuffle([...a.pairs,...b.pairs].map(q=>q.slice())).filter((q,i,l)=>l.findIndex(r=>r[0]===q[0]&&r[1]===q[1])===i).slice(0,3);return o}
function pickWeighted(list){const tot=list.reduce((t,x)=>t+x[0],0);let r=Math.random()*tot;for(const x of list){r-=x[0];if(r<=0)return x[1]}return list[0][1]}
const AI_SPECIALTIES={vp_rush:['vpPush','lookahead'],shop_deck:['shopLookW','deckOrderW','comboW'],corp_policy:['corpW','comboW'],counter_opp:['threatW','tempoW']};
function specialistGenome(spec,elitePool){
  const o=seededRandomGenome(elitePool,1.0),focus=AI_SPECIALTIES[spec]||[];
  o.spec=spec;
  for(const k of EXTRA_KEYS){const [lo,hi]=W_RANGE[k];o[k]=focus.includes(k)?+(lo+(0.55+0.45*Math.random())*(hi-lo)).toFixed(2):+(lo+0.35*Math.random()*(hi-lo)).toFixed(2)}
  return o;
}
function pickOneTrickTarget(sitStats,wpaCard){
  const ids=shopIds().filter(k=>CARDS[k]&&CARDS[k].status==='auto');
  if(!ids.length)return null;
  let best=ids[0],bs=-1;
  for(const id of ids){
    const n=(wpaCard[id]?wpaCard[id][1]:0)+(sitStats[id]?Object.values(sitStats[id]).reduce((s,x)=>s+x[1],0):0);
    const sc=(1/(1+n))+Math.random()*0.15;
    if(sc>bs){bs=sc;best=id}
  }
  return best;
}
function oneTrickGenome(targetCard,elitePool){
  const o=seededRandomGenome(elitePool,1.0);
  o.spec='one_trick';o.oneTrickCard=targetCard;o.extraVars=true;
  return o;
}
function shareBestStrategies(rankedExtras,elitePool){
  if(!rankedExtras.length)return null;
  const nonOT=rankedExtras.filter(x=>x[1].spec!=='one_trick');
  const baseList=nonOT.length?nonOT:rankedExtras;
  const g=normG(baseList[0][1]);g.extraVars=true;g.spec='shared';delete g.oneTrickCard;
  for(const [spec,keys] of Object.entries(AI_SPECIALTIES)){
    const hit=baseList.find(x=>x[1].spec===spec)||baseList[0];
    if(hit)for(const k of keys)g[k]=hit[1][k];
  }
  if(elitePool&&elitePool.length){const base=elitePool[0];for(const k of ['atk','vote','pop','act','gOver','gPres','gShop','gLocal'])if(Math.random()<0.5)g[k]=base[k]}
  return g;
}
async function trainAI({gens=5,popSize=24,rounds=8,benchGames=4,immigrants=0.2,extraRate=0.10,onProgress=()=>{} }={}){
  let pop=(AI_DATA.pop&&AI_DATA.pop.length?AI_DATA.pop:[AI_DATA.w]).map(normG);
  while(pop.length<popSize)pop.push(Math.random()<0.5?mutate(rand(pop),0.25):randomGenome(Math.random()<extraRate));
  pop=pop.slice(0,popSize);
  const cardStats=AI_DATA.card||{};const sitStats=AI_DATA.sitCard||{};const sitBase=AI_DATA.sitBase||{};
  const wpaCard=AI_DATA.wpaCard||{};const wpaPair=AI_DATA.wpaPair||{};const pairStats=AI_DATA.pair||{};let played=0;const hist=AI_DATA.hist||[];
  const recordOutcome=(out,genCard,seats)=>{if(out.winner==null)return;out.players.forEach((pl,k)=>{
    const finalWP=out.winner===k?1:0;
    const ids=new Set([...pl.deck,...pl.discard,...pl.hand,...pl.purged,...pl.classified,...(out.inPlay||[]).filter(c=>c.owner===k)].map(c=>c.id));
    ids.forEach(id=>{
      const s=cardStats[id]||(cardStats[id]=[0,0]);s[1]++;if(out.winner===k)s[0]++;
      const q=genCard[id]||(genCard[id]=[0,0]);q[1]++;if(out.winner===k)q[0]++;
      if(!STARTER_IDS.includes(id)&&id!=='ai'){
        const sc=sitStats[id]||(sitStats[id]={});
        const tags=(pl._sitSeen&&pl._sitSeen[id])?[...pl._sitSeen[id]]:cardSituations(id,pl);
        for(const tag of tags){
          const r=sc[tag]||(sc[tag]=[0,0]);r[1]++;if(out.winner===k)r[0]++;
          const br=sitBase[tag]||(sitBase[tag]=[0,0]);br[1]++;if(out.winner===k)br[0]++;
        }
        const wpBuy=(pl._wpAtBuy&&pl._wpAtBuy[id]!=null)?pl._wpAtBuy[id]:0.5;
        const wc=wpaCard[id]||(wpaCard[id]=[0,0]);wc[0]+=(finalWP-wpBuy);wc[1]++;
      }
    });
    const b=[...ids].filter(id=>!STARTER_IDS.includes(id)&&id!=='ai').sort();
    const ot=seats&&seats[k]&&seats[k].w&&seats[k].w.oneTrickCard;
    if(ot&&ids.has(ot)){
      const netWpa=finalWP-((pl._wpAtBuy&&pl._wpAtBuy[ot]!=null)?pl._wpAtBuy[ot]:0.5);
      for(const ob of b){if(ob===ot)continue;const pk=ot<ob?ot+'|'+ob:ob+'|'+ot;const wp=wpaPair[pk]||(wpaPair[pk]=[0,0]);wp[0]+=netWpa;wp[1]++}
    }
    for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){const s=pairStats[b[i]+'|'+b[j]]||(pairStats[b[i]+'|'+b[j]]=[0,0]);s[1]++;if(out.winner===k)s[0]++}
  })};
  const specNames=Object.keys(AI_SPECIALTIES);
  for(let g=0;g<gens;g++){
    const wins=pop.map(()=>0);const genCard={};
    // random pairings: every strategy plays `rounds` games against random opponents
    const matches=[];for(let r=0;r<rounds;r++){const idx=shuffle(pop.map((_,i)=>i));for(let k=0;k+1<idx.length;k+=2)matches.push([idx[k],idx[k+1]])}
    // Dynamic probe rate: higher early / for under-sampled cards, then tapers toward extraRate
    const shopAll=shopIds().filter(k=>CARDS[k]&&CARDS[k].status==='auto');
    const cov=shopAll.filter(id=>(wpaCard[id]?wpaCard[id][1]:0)>=6).length/Math.max(1,shopAll.length);
    const dynRate=Math.min(0.25,Math.max(extraRate,extraRate+0.12*(1-cov)));
    const extraMatches=Math.max(specNames.length+2,Math.round(matches.length*dynRate));
    const ot1=pickOneTrickTarget(sitStats,wpaCard),ot2=pickOneTrickTarget(sitStats,wpaCard);
    const extraPool=[...specNames.map(sp=>specialistGenome(sp,pop.slice(0,4))),...(ot1?[oneTrickGenome(ot1,pop.slice(0,4))]:[]),...(ot2&&ot2!==ot1?[oneTrickGenome(ot2,pop.slice(0,4))]:[])];
    const extraWins=extraPool.map(()=>0),extraGames=extraPool.map(()=>0);
    for(let em=0;em<extraMatches;em++){
      const ei=em%extraPool.length,oppIdx=Math.floor(Math.random()*pop.length),me=em%2;
      const seats=me?[pop[oppIdx],extraPool[ei]]:[extraPool[ei],pop[oppIdx]];
      const aiSeats=seats.map(w=>({level:'train',eps:0.05,w,useBias:false}));
      const out=await simGame(aiSeats);played++;extraGames[ei]++;
      if(out.winner===me)extraWins[ei]++;else if(out.winner!=null)wins[oppIdx]++;
      recordOutcome(out,genCard,aiSeats);
    }
    for(const seats of matches){
      const aiSeats=seats.map(k=>({level:'train',eps:0.05,w:pop[k],useBias:false}));
      const out=await simGame(aiSeats);played++;
      if(out.winner!=null)wins[seats[out.winner]]++;
      recordOutcome(out,genCard,aiSeats);
      onProgress({gen:g+1,gens,played,wins:wins.slice()});
    }
    // a few games each against the standing champions, so progress is measured against something fixed
    const bench=[normG(typeof AI_TRAINED!=='undefined'?AI_TRAINED.w:W_DEFAULT),W_DEFAULT];
    for(let i=0;i<pop.length;i++)for(let r=0;r<benchGames;r++){const bw=bench[r%bench.length];const me=r%2;const seats=me?[bw,pop[i]]:[pop[i],bw];
      const out=await simGame(seats.map(w=>({level:'train',eps:0.05,w,useBias:false})));played++;if(out.winner===me)wins[i]++}
    const extraRanked=extraPool.map((w,i)=>[extraGames[i]?extraWins[i]/extraGames[i]:0,w]).sort((a,b)=>b[0]-a[0]);
    const extraScored=extraRanked.filter(x=>x[0]>=0.5&&x[1].spec!=='one_trick').map(x=>x[1]);
    const ranked=pop.map((w,i)=>[wins[i],w]).sort((a,b)=>b[0]-a[0]);
    const winners=ranked.filter(x=>x[0]>0);const parents=winners.length>=2?winners:ranked.slice(0,2).map(x=>[x[0]||1,x[1]]);
    const shared=shareBestStrategies(extraRanked,ranked.slice(0,4).map(x=>x[1]));
    const elitePool=[...(shared?[shared]:[]),...ranked.slice(0,5).map(x=>x[1]),...extraScored];
    const dropped=pop.length-winners.length;
    const next=ranked.slice(0,3).map(x=>x[1]);
    if(shared&&next.length<popSize-1)next.push(shared);
    const nImm=Math.round(popSize*immigrants);
    while(next.length<popSize-nImm){const a=pickWeighted(parents),b=pickWeighted(parents);next.push(mutate(crossover(a,b),0.08))}
    while(next.length<popSize)next.push(seededRandomGenome(elitePool,extraRate+0.15));
    const per=rounds+benchGames;hist.push({gen:(AI_DATA.gens||0)+1,best:ranked[0][0],games:rounds,per,avg:+(wins.reduce((a,b)=>a+b,0)/wins.length).toFixed(2),winners:winners.length,dropped});
    AI_DATA={w:ranked[0][1],pop:next,card:cardStats,sitCard:sitStats,sitBase,wpaCard,wpaPair,pair:pairStats,genCard,genWins:ranked.map(x=>x[0]),hist:hist.slice(-200),gens:(AI_DATA.gens||0)+1,games:(AI_DATA.games||0)+played};played=0;
    pop=next;
    try{localStorage.setItem(AI_KEY,JSON.stringify(AI_DATA))}catch(e){}
  }
  return AI_DATA;
}
// Win rate of A over decided games only (ties and unfinished games are left out). evalVs.last holds the counts.
async function evalVs(wA,wB,n=20){let a=0,b=0,t=0;for(let r=0;r<n;r++){const seats=r%2?[wB,wA]:[wA,wB];const out=await simGame(seats.map(w=>({level:'t',eps:0.02,w,useBias:false})));const ai=r%2?1:0;if(out.winner===ai)a++;else if(out.winner==null)t++;else b++}evalVs.last={wins:a,losses:b,ties:t};return a+b?a/(a+b):0.5}

/* ---------- training lab UI ---------- */
function openLab(){
  const m=$('#modal');const sb=AI_DATA.sitBase||{};const topSit=[];
  for(const [id,tags] of Object.entries(AI_DATA.sitCard||{}))for(const [tag,s] of Object.entries(tags))if(s[1]>=6){
    const br=sb[tag],base=(br&&br[1]>=10)?br[0]/br[1]:0.5;
    topSit.push([id,tag,s[0]/s[1],s[0]/s[1]-base,s[1]]);
  }
  topSit.sort((a,b)=>b[3]-a[3]);
  const gtop=Object.entries(AI_DATA.genCard||{}).filter(([id,s])=>s[1]>=3&&!STARTER_IDS.includes(id)).map(([id,s])=>[id,s[0]/s[1],s[1]]).sort((a,b)=>b[1]-a[1]);
  const h=(AI_DATA.hist||[])[(AI_DATA.hist||[]).length-1];const per=h&&(h.per||12);
  const nm=id=>esc(CARDS[id]?CARDS[id].name:id);
  const prs=Object.entries(AI_DATA.pair||{}).filter(([,s])=>s[1]>=15).map(([k,s])=>[k.split('|'),s[0]/s[1],s[1]]).sort((a,b)=>b[1]-a[1]);
  const prRow=([[a,b],r,n])=>`${nm(a)} + ${nm(b)}: ${(r*100).toFixed(0)}% <span class="muted">(${n})</span>`;
  const latest=h?`<p><b>Latest generation (${h.gen}):</b> best strategy won ${h.best} of ${per} games (${Math.round(100*h.best/per)}%). Average strategy ${h.avg!=null?Math.round(100*h.avg/per)+'%':'?'}. ${h.winners} of ${(AI_DATA.genWins||[]).length||24} strategies won at least once.${AI_DATA.genWins?'<br><span class="muted">Each strategy this generation: '+AI_DATA.genWins.map(w=>Math.round(100*w/per)+'%').join(', ')+'</span>':''}</p>`:'';
  m.className='center';m.innerHTML=`<div class="box lab"><h3>AI training lab</h3>
   <p class="muted">A population of AI strategies plays the "Automatic cards only" version. Each strategy has genes for how it values each card and faction combos, how often it buys, and its goal mix (overthrow, president, shop, local elections). Strategies that win no games are dropped. Winners breed: children mix genes from two winners with small mutations, the top 3 survive unchanged, and 20% brand-new random strategies join each generation. Medium uses the best one; Hard uses the shipped champion. Both buy cards using situational win rates (how well a card performs in the current phase, score, control, and faction mix) and pair win rates, which also learn from finished games with human players (each counts ${HUMAN_W}x, or ${HUMAN_BEAT_AI_W}x when a human beats the AI). Trained so far: ${AI_DATA.gens||0} generations, ${AI_DATA.games||0} games. Learned from ${AI_DATA.humanGames||0} game(s) with human players in this browser.</p>
   <div class="srow"><label>Generations <select id="labG">${[1,3,5,10,20].map(n=>`<option ${n===5?'selected':''}>${n}</option>`).join('')}</select></label> <button class="primary" id="labGo">Train</button> <button id="labReset">Reset training</button> <button id="labClose">Close</button></div>
   <p id="labOut" class="muted"></p>${latest}
   <details><summary>Current weights</summary><pre style="white-space:pre-wrap;font-size:12px">${esc(Object.entries(AI_DATA.w).filter(([,v])=>typeof v==='number').map(([k,v])=>`${k}: ${(+v).toFixed(2)}`).join('   '))}
Goal mix: overthrow ${((AI_DATA.w.gOver??0)*100).toFixed(0)}%, president ${((AI_DATA.w.gPres??0)*100).toFixed(0)}%, shop ${((AI_DATA.w.gShop??0)*100).toFixed(0)}%, local ${((AI_DATA.w.gLocal??0)*100).toFixed(0)}%
Favourite card pairs: ${esc((AI_DATA.w.pairs||[]).map(([a,b])=>(CARDS[a]?CARDS[a].name:a)+' + '+(CARDS[b]?CARDS[b].name:b)).join(', ')||'none')}
Favorite cards: ${esc(Object.entries(AI_DATA.w.cv||{}).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([id,v])=>(CARDS[id]?CARDS[id].name:id)+' +'+v).join(', '))}
Avoided cards: ${esc(Object.entries(AI_DATA.w.cv||{}).sort((a,b)=>a[1]-b[1]).slice(0,8).map(([id,v])=>(CARDS[id]?CARDS[id].name:id)+' '+v).join(', '))}</pre></details>
   ${gtop.length?`<details><summary>Card win rates, latest generation only (3+ games)</summary><div style="font-size:12px;columns:2">${gtop.map(([id,r,n])=>`${nm(id)}: ${(r*100).toFixed(0)}% <span class="muted">(${n})</span>`).join('<br>')}</div></details>`:''}
   <details><summary>Card pair win rates (bought cards in the same deck, 15+ games)</summary><div style="font-size:12px">${prs.length?`<b>Best</b><div style="columns:2">${prs.slice(0,30).map(prRow).join('<br>')}</div><b>Worst</b><div style="columns:2">${prs.slice(-20).reverse().map(prRow).join('<br>')}</div>`:'No data yet.'}</div></details>
   <details><summary>Situational card win rates vs. situation baseline (6+ games)</summary><div style="font-size:12px;columns:2">${topSit.slice(0,80).map(([id,tag,r,lift,n])=>`${esc(C(id).name)} [${esc(tag)}]: ${(r*100).toFixed(0)}% (${lift>=0?'+':''}${(lift*100).toFixed(0)}%) <span class="muted">(${n})</span>`).join('<br>')||'No situational data yet — run a generation or finish a game to start tracking.'}</div></details></div>`;
  m.hidden=false;
  $('#labClose').onclick=()=>{m.hidden=true;m.innerHTML=''};
  $('#labReset').onclick=()=>{AI_DATA=typeof AI_TRAINED!=='undefined'?JSON.parse(JSON.stringify(AI_TRAINED)):{w:{...W_DEFAULT},card:{},gens:0,games:0};localStorage.removeItem(AI_KEY);openLab()};
  $('#labGo').onclick=async()=>{const gens=+$('#labG').value;$('#labGo').disabled=true;const t0=Date.now();
    for(let g=0;g<gens;g++){await trainAI({gens:1,onProgress:s=>{$('#labOut').textContent=`Generation ${g+1}/${gens}: ${s.played} games (${((Date.now()-t0)/1000).toFixed(0)}s).`}});const h=AI_DATA.hist[AI_DATA.hist.length-1];$('#labOut').textContent=`Generation ${g+1}/${gens}: ${h.winners} strategies won games, ${h.dropped} dropped.`;await new Promise(r=>setTimeout(r,0))}
    G=null;openLab();$('#labOut').textContent=`Done: ${gens} generation(s) in ${((Date.now()-t0)/1000).toFixed(0)}s. Saved in this browser.`};
}

// President commit as a small zero-sum game against the opponent with the most picked-up votes:
// each side splits its votes between President (2 VP to the higher total, ties by popularity) and
// local elections (1 VP each, once per District it controls; each one costs more than the last, see localCost). Solved by fictitious play; the AI
// samples its commit from the resulting mixed strategy, so it sometimes holds votes back for locals.
function presCommit(p,f){
  if(!G.fist||f<=0)return null;
  const ctlN=i=>G.districts.filter((_,d)=>controller(d)===i).length;
  const opps=G.players.filter(q=>q.idx!==p.idx);if(!opps.length)return f;
  const o=opps.reduce((a,b)=>(G.fist[b.idx]||0)>(G.fist[a.idx]||0)?b:a);
  const g=G.fist[o.idx]||0,mc=ctlN(p.idx),oc=ctlN(o.idx);
  const inPlayCards=q=>G.districts.flatMap(d=>d.cards).filter(c=>c.owner===q.idx&&c.faceUp);
  const protCnt=q=>inPlayCards(q).filter(c=>c.id==='protestor').length;
  const otherEnt=q=>inPlayCards(q).some(c=>c.id!=='protestor'&&staysEntrenched(c));
  const pProt=protCnt(p),oProt=protCnt(o),pOtherEnt=otherEnt(p),oOtherEnt=otherEnt(o);
  const VW=Math.max(1,vpWin()),pNeed=VW-p.vp,oNeed=VW-o.vp;
  const gene=p.ai&&p.ai.gene;
  const presW=gene&&gene.presCare?gene.presCare:0;
  const hasPresPayoff=q=>inPlayCards(q).some(c=>['assassinate','ice','mk-ultra','operative','phase-end-police'].includes(c.id))||q.hand.some(c=>['assassinate','ice','mk-ultra','operative','phase-end-police'].includes(c.id));
  const pPresBonus=presW&&hasPresPayoff(p)?0.8*presW:0;
  const oPresBonus=presW&&hasPresPayoff(o)?0.8*presW:0;
  const holdBest=(rem,cDist,bankRate)=>{let best=0;const maxL=localMax(rem,cDist);
    for(let k=0;k<=maxL;k++){const v=k+(rem-localTotal(k))*bankRate;if(v>best)best=v}return best};
  const pay=(a,b)=>{
    const winA=a>b||(a===b&&p.pop>o.pop),winB=b>a||(a===b&&o.pop>p.pop);
    const pBank=(pOtherEnt||(!winA&&pProt>0))?0.55:0;
    const oBank=(oOtherEnt||(!winB&&oProt>0))?0.55:0;
    const hA=holdBest(f-a,mc,pBank),hB=holdBest(g-b,oc,oBank);
    const gA=(winA?2:0)+Math.floor(hA),gB=(winB?2:0)+Math.floor(hB);
    const presValA=winA?(2-(pProt*0.5)+pPresBonus+(gA>=pNeed?4:0)):0;
    const presValB=winB?(2-(oProt*0.5)+oPresBonus+(gB>=oNeed?4:0)):0;
    return (presValA+hA)-(presValB+hB);
  };
  const A=f+1,B=g+1,ca=Array(A).fill(0),cb=Array(B).fill(0);let ia=f,ib=g;
  const evW=gene&&gene.exploitVote?gene.exploitVote:0;
  const oPat=typeof oppPat==='function'?oppPat(o.idx):null;
  const hasVotePat=evW>0&&oPat&&oPat.voteN>=1&&oPat.voteFist>0&&g>0;
  const expB=hasVotePat?Math.max(0,Math.min(g,Math.round((oPat.votePres/oPat.voteFist)*g))):g;
  const exploitConf=hasVotePat?Math.min(0.75,(oPat.voteN/2.5)*evW):0;
  for(let t=0;t<400;t++){
    const bUse=(hasVotePat&&Math.random()<exploitConf)?Math.max(0,Math.min(g,expB+(Math.random()<0.2?(Math.random()<0.5?-1:1):0))):ib;
    ca[ia]++;cb[bUse]++;
    let best=-1e9;for(let a=A-1;a>=0;a--){let s2=0;for(let b=0;b<B;b++)s2+=cb[b]*pay(a,b);if(s2>best+1e-9){best=s2;ia=a}}
    let worst=1e9;for(let b=B-1;b>=0;b--){let s2=0;for(let a=0;a<A;a++)s2+=ca[a]*pay(a,b);if(s2<worst-1e-9){worst=s2;ib=b}}}
  let r=Math.random()*ca.reduce((x,y)=>x+y,0);for(let a=0;a<A;a++){r-=ca[a];if(r<0)return a}return f;
}
// Learn from real games: when a game with at least one human seat ends with a winner, every player's
// cards (deck, hand, discard, purge, Classified, in play) update the card and pair win rates the AIs buy with.
// A human game counts HUMAN_W times, since self-play adds tens of thousands of games.
const HUMAN_W=5,HUMAN_BEAT_AI_W=10;// a human win over the AI counts double: those are the games the AI most needs to learn from
function learnFromGame(winner){
  if(!G||G.sim||winner==null||G.learned||G.players.length!==2||!G.players.some(p=>!p.ai))return;G.learned=true;
  const gw=G.players[winner].ai?HUMAN_W:HUMAN_BEAT_AI_W;
  const card=AI_DATA.card||(AI_DATA.card={}),sitCard=AI_DATA.sitCard||(AI_DATA.sitCard={}),sitBase=AI_DATA.sitBase||(AI_DATA.sitBase={}),pair=AI_DATA.pair||(AI_DATA.pair={});
  G.players.forEach((pl,k)=>{const won=winner===k?gw:0;
    const ids=new Set([...pl.deck,...pl.discard,...pl.hand,...pl.purged,...pl.classified,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===k)].map(c=>c.id));
    ids.forEach(id=>{const s2=card[id]||(card[id]=[0,0]);s2[1]+=gw;s2[0]+=won;
      if(!STARTER_IDS.includes(id)&&!CARDS[id].token){const sc=sitCard[id]||(sitCard[id]={});const tags=(pl._sitSeen&&pl._sitSeen[id])?[...pl._sitSeen[id]]:cardSituations(id,pl);for(const tag of tags){const r=sc[tag]||(sc[tag]=[0,0]);r[1]+=gw;r[0]+=won;const br=sitBase[tag]||(sitBase[tag]=[0,0]);br[1]+=gw;br[0]+=won}}});
    const b=[...ids].filter(id=>!STARTER_IDS.includes(id)&&!CARDS[id].token).sort();
    for(let i=0;i<b.length;i++)for(let j=i+1;j<b.length;j++){const s2=pair[b[i]+'|'+b[j]]||(pair[b[i]+'|'+b[j]]=[0,0]);s2[1]+=gw;s2[0]+=won}});
  AI_DATA.humanGames=(AI_DATA.humanGames||0)+1;AI_DATA._avg=null;
  try{localStorage.setItem(AI_KEY,JSON.stringify(AI_DATA))}catch(e){}
}
