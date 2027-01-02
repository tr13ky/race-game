"use strict";
/* ============================================================
   CARD RULES ENGINE + EDITOR
   Card abilities are data (DEFAULT_RULES in data/rules.js, policies in data/policies.js, plus edits saved in this browser).
   Three layers, each built only from the one below:
     1. PRIMITIVES (PRIM, below): the only code that changes game state for an effect: target, moveZone, play, gain, modify, setStatus, ...
     2. KEYWORDS (data/keywords.js): named macros of primitive steps (kill, draw, silence ...); ACTION_ALIASES maps old action names to them.
     3. RULES (data/rules.js, data/policies.js): a card or policy is a list of abilities {on:<trigger>, do:[steps]}. A step is {a:<primitive|keyword|alias>, ...params}.
        Triggers: TRIGGERS / events: EVENTS / persistent effects: MODS / replacement effects: on:'replace'. Amounts and conditions: data/conditions.js.
   Add a card: one entry in DEFAULT_RULES (data/rules.js), using keywords where one exists. Add a keyword: one entry in KEYWORDS.
   Add a primitive: PRIM.name={cat,label,params,ai,text,run}; it needs a general meaning (never a one-card action), so the editor and the AI pick it up.
   Add a persistent effect: MODS.name={hook,label,params,text,ai} plus a modList(hook) call where the engine asks for it.
   ============================================================ */
const RULES_KEY='race-card-rules-v1';
const TRIGGERS={activate:'Activate',phaseEnd:'Phase End',turnStart:'At the start of the turn (after drawing)',controllerPhaseEnd:'Phase End, if someone controls this District (that player runs it)',electionStart:'At the start of the Election',enter:'When this enters a District, Activate',discard:'When put in discard (from hand or a card effect)',purge:'When purged',discardOrPurge:'When purged or put in discard',killed:'When this is killed',anyDiscard:'When put in discard (any way, including clean up)',zone:'When this card is put into a zone',buyCost:'Additional cost to buy this card',zoneAct:'Activate from another zone',targeted:'When this card is targeted',replace:'Replacement effect: instead of something that would happen',whenever:'While this is in play: whenever an event happens',persistent:'While this is in play: persistent effect',bought:'When you buy this card',note:'Rule text only (you apply it by hand)'};
const CONDS_BASE=Object.fromEntries(Object.entries(COND_ALIASES).map(([k,v])=>[k,v.label]));
const CONDS=new Proxy(CONDS_BASE,{get:(o,k)=>typeof k==='string'&&k.startsWith('count:')?countLabel(k):o[k]});
/* Counting "how much there is of something": used by conditions (count:what:cmp:n:faction) and amounts (count:what::per:faction). */
const COUNT_WHAT=Object.fromEntries(Object.entries(COUNT_ALIASES).map(([k,v])=>[k,v.label]));

// 'chosen' in a faction filter = the card variable 'type' (old spelling of 'var:type').
// 'var:<name>' in a faction filter = a card variable (x.vars, then card.vars); old 'chosen' = var:type.
function resF(f,c,x){if(f==='chosen')f='var:type';if(typeof f==='string'&&f.startsWith('var:')){const n=f.slice(4);const v=(x&&getVar(x,n))??(c&&c.vars&&c.vars[n]);return v||'(no type chosen)'}return f}
const facL=f=>f==='chosen'||f==='var:type'?'the chosen type':f;

/* ---------- expressions: amounts and conditions (data/conditions.js) ---------- */
// Card variables: x.vars = this ability run, card.vars = this card while it is in play (set by choose / set).
function getVar(x,name){const v=x.vars&&x.vars[name];if(v!==undefined)return v;const c=x.card;return c&&c.vars?c.vars[name]:undefined}
function setVar(x,name,val,scope){if(scope==='card'&&x.card){(x.card.vars=x.card.vars||{})[name]=val}else{(x.vars=x.vars||{})[name]=val}}
const getD=x=>{const d=getVar(x,'district');return d==null?null:d};
const setD=(x,d)=>setVar(x,'district',d);
function parseCount(k){const [,what,cmp,n,fac]=String(k).split(':');return {what:what||'unitsHere',cmp:cmp||'>=',n:n===''||n==null?1:+n,fac:fac||''}}
function countLabel(k){const q=parseCount(k);return `${COUNT_WHAT[q.what]||q.what}${q.fac?' ('+facL(q.fac)+')':''} is ${COUNT_CMP[q.cmp]||q.cmp} ${q.n}`}
function countAmtLabel(k){const q=parseCount(k);return `${q.n!==1?q.n+' per':'1 per'} ${(COUNT_WHAT[q.what]||q.what).toLowerCase()}${q.fac?' ('+facL(q.fac)+')':''}`}
// 'count:what:cmp:n:fac' (old string) -> expression
function countExpr(q){const al=COUNT_ALIASES[q.what];if(!al)return 0;const e=clone(al.e);if(e.count&&q.fac)e.count[al.facAs||'faction']=q.fac;return e}
const sumBy=(a,f)=>a.reduce((s,c)=>s+f(c),0);
function countFn(o){
  return x=>{
    if(!G||!G.districts)return 0;const p=x.p,d=x.d,ds=getD(x);
    const fac=o.faction?resF(o.faction,x.card,x):'',nf=o.notFaction?resF(o.notFaction,x.card,x):'';
    const ff=c=>(!fac||factionsOf(c).includes(fac))&&!(nf&&factionsOf(c).includes(nf));
    const own=c=>o.owner==='me'?c.owner===p.idx:o.owner==='opp'?c.owner!==p.idx:true;
    const zone=o.zone||'play';
    if(zone!=='play'){const z={hand:p.hand,deck:p.deck,discard:p.discard,purge:p.purged,classified:p.classified}[zone]||[];return z.filter(c=>ff(c)&&(o.kind!=='unit'||isUnit(c))).length}
    let list;const w=o.where||'any';
    if(w==='here'||w==='hereOnly')list=d>=0?cardsAt(d).filter(c=>c.faceUp):[];else if(w==='there')list=ds!=null&&ds>=0?cardsAt(ds).filter(c=>c.faceUp):[];else list=allInPlay();
    let n=0;
    if(o.corps!=='only')n+=list.filter(c=>own(c)&&ff(c)&&(o.kind!=='unit'||isUnit(c))&&!(o.notSelf&&c===x.card)).length;
    if(o.corps){const dl=w==='any'?G.districts.map((_,i)=>i):w==='there'?(ds!=null&&ds>=0?[ds]:[]):(d>=0?[d]:[]);
      const ks=dl.flatMap(i=>G.districts[i].corps.filter(k=>own(k)&&(!fac||G.districts[i].policy.f===fac)&&!(nf&&G.districts[i].policy.f===nf)));
      n=(o.corps==='only'?0:n)+(o.sum==='val'?sumBy(ks,k=>k.val):ks.length)}
    return n}}
const PATHS={
  'me.sharesType':x=>{const cs=allInPlay().filter(c=>c.owner===x.p.idx&&c.faceUp);return !cs.length||ALL_TYPES.some(f=>cs.every(c=>factionsOf(c).includes(f)))},'me.money':x=>x.p.money,'me.pop':x=>x.p.pop,'me.vp':x=>x.p.vp,'me.net':x=>x.p.net,'me.idx':x=>x.p.idx,'me.handN':x=>x.p.hand.length,'me.hasTop':x=>!!topCard(x.p),'me.vpGained':x=>x.p.vp-(x.p.vpStart??x.p.vp),
  'me.controlled':x=>G.districts.filter((_,i)=>controller(i)===x.p.idx).length,'me.wouldOverthrow':x=>wouldOverthrow(x.p),'me.canOverthrow':x=>canOverthrow(x.p),
  'me.overthrew':x=>!!(G.overthrew&&G.overthrew.p===x.p.idx&&G.overthrew.round===G.round),
  'opp.vp':x=>sumBy(G.players.filter(q=>q!==x.p),q=>q.vp),'opp.vpGained':x=>sumBy(G.players.filter(q=>q!==x.p),q=>Math.max(0,q.vp-(q.vpStart??q.vp))),'oppMax.pop':x=>Math.max(-Infinity,...G.players.filter(q=>q!==x.p).map(q=>q.pop)),
  'game.round':()=>G.round,'game.president':()=>G.president,'game.districts':()=>G.districts.length,'here.ctl':x=>{if(x.d<0)return -1;const w=controller(x.d);return w==null?-1:w},
  'game.presPolicy':()=>!!G.presPolicy,'ev.amount':x=>(x.ev&&x.ev.amount)||0,
  'this.votes':x=>x.card&&inPlay(x.card)?votesOn(x.card):0,'this.atk':x=>x.card&&inPlay(x.card)?atkOf(x.card):0,'this.acts':x=>x.card?(x.card.acts||0):0,'this.entrenched':x=>!!(x.card&&inPlay(x.card)&&staysEntrenched(x.card)),
  'this.prev.votes':x=>x.card&&x.card.prev?x.card.prev.votes:0,'this.prev.atk':x=>x.card&&x.card.prev?x.card.prev.atk:0,'this.prev.since':x=>x.card&&x.card.prev?G.round-x.card.prev.round:99,
  'this.leftAtk':x=>{const c=x.card;if(c&&c.leftAtk!=null)return c.leftAtk;const a=def(c).atk;return typeof a==='number'?a:0},'this.printedAtk':x=>{const a=def(x.card).atk;return typeof a==='number'?a:0},
  'last.name':x=>x.last?def(x.last).name:null,'last.prev.votes':x=>(x.last&&x.last.prev&&x.last.prev.votes)||0,'val':x=>x.val||0,'did':x=>!!x.did
};
const PLAYER_PATHS={money:q=>q.money,pop:q=>q.pop,vp:q=>q.vp};
const XC=new Map(),XO=new WeakMap();
const cmpOp={'>=':(a,b)=>a>=b,'<=':(a,b)=>a<=b,'=':(a,b)=>a===b,'>':(a,b)=>a>b,'<':(a,b)=>a<b};
// compile an expression to fn(x). mode 'c': a string is a condition alias (unknown = true); mode 'n': an amount alias (unknown = number).
function cx(e,mode){
  const sk=typeof e==='string';let r=sk?XC.get(mode+e):(e&&typeof e==='object'?XO.get(e):null);if(r)return r;
  r=cxMake(e,mode);if(sk)XC.set(mode+e,r);else if(e&&typeof e==='object')XO.set(e,r);return r}
function cxMake(e,mode){
  const C=mode==='c';
  if(e==null||e==='')return C?()=>true:()=>0;
  if(typeof e==='number'||typeof e==='boolean')return ()=>e;
  if(typeof e==='string'){
    if(e.startsWith('count:')){const q=parseCount(e);const ce=countExpr(q);if(C)return cx({cmp:[ce,q.cmp,q.n]},'n');return cx({...ce,mul:q.n||1},'n')}
    if(C){const pf=condPrefix(e);if(pf)return cx(pf.e,'c');
      const a=COND_ALIASES[e];return a?(a.e==null?()=>true:cx(a.e,'c')):()=>true}
    const a=NUM_ALIASES[e];return a?cx(a.e,'n'):()=>+e||0}
  let f;const N=a=>cx(a,'n'),B=a=>cx(a,'c');
  if(e.v!=null){const p=String(e.v);if(p.startsWith('var:')){const nm=p.slice(4);f=x=>{const v=getVar(x,nm);return v===undefined?null:v}}
    else if(PATHS[p])f=PATHS[p];else f=()=>0}
  else if(e.count)f=countFn(e.count);
  else if(e.cmp){const [a,op,b]=e.cmp,fa=N(a),fb=N(b),o=cmpOp[op]||cmpOp['='];f=x=>o(fa(x),fb(x))}
  else if(e.eq){const [fa,fb]=e.eq.map(N);f=x=>{const a=fa(x),b=fb(x);return a!=null&&b!=null&&a!==''&&b!==''&&a===b}}
  else if(e.and){const fs=e.and.map(B);f=x=>fs.every(g=>g(x))}
  else if(e.or){const fs=e.or.map(B);f=x=>fs.some(g=>g(x))}
  else if(e.not!==undefined){const g=B(e.not);f=x=>!g(x)}
  else if(e.rank){const path=String(e.rank).replace(/^me\./,'');const pf=PLAYER_PATHS[path]||(()=>0);f=x=>{const vs=G.players.map(pf),m=pf(x.p),best=e.is==='highest'?Math.max(...vs):Math.min(...vs);return e.ties===false?m===best&&vs.filter(v=>v===best).length===1:m===best}}
  else if(e.fac){const w=e.of==='this'?(x=>x.card):(x=>x.last);f=x=>{const c=w(x);return !!(c&&factionsOf(c).includes(resF(e.fac,x.card,x)))}}
  else f=()=>0;
  if(e.atLeast!=null||e.atMost!=null||e.mul!=null||e.div!=null||e.add!=null){const g=f;f=x=>{let v=+g(x)||0;if(e.atLeast!=null)v=Math.max(e.atLeast,v);if(e.atMost!=null)v=Math.min(e.atMost,v);if(e.mul!=null)v*=e.mul;if(e.div!=null)v=Math.floor(v/e.div);if(e.add!=null)v+=e.add;return v}}
  return C?(x=>!!f(x)):f}
const num=(x,n)=>cx(n,'n')(x)||0;
const cond=(k,x)=>!k||cx(k,'c')(x);
// text of an expression (editor, card text)
function exprText(e){
  if(e==null||e==='')return 'always';if(typeof e==='number')return String(e);
  if(typeof e==='string')return CONDS[e]||(NUM_ALIASES[e]&&NUM_ALIASES[e].label)||e;
  const T=exprText;let s;
  if(e.v!=null)s=String(e.v).startsWith('var:')?`the chosen ${String(e.v).slice(4)}`:e.v;
  else if(e.count){const o=e.count;s=`number of ${o.corps==='only'?'corporations':(o.corps?'cards and corporations':(o.kind==='unit'?'units':'cards'))}${o.owner==='me'?' you control':o.owner==='opp'?' opponents control':''}${o.where==='here'||o.where==='hereOnly'?' here':o.where==='there'?' in that District':''}${o.faction?' ('+facL(o.faction)+')':''}${o.notFaction?' not '+facL(o.notFaction):''}${o.zone&&o.zone!=='play'?' in your '+o.zone:''}${o.sum?' (total size)':''}`}
  else if(e.cmp)s=`${T(e.cmp[0])} is ${COUNT_CMP[e.cmp[1]]||e.cmp[1]} ${T(e.cmp[2])}`;
  else if(e.eq)s=`${T(e.eq[0])} is ${T(e.eq[1])}`;
  else if(e.and)s=e.and.map(T).join(' and ');else if(e.or)s=e.or.map(T).join(' or ');else if(e.not!==undefined)s=`not (${T(e.not)})`;
  else if(e.rank)s=`your ${String(e.rank).replace(/^me\./,'')} is the ${e.is||'lowest'}${e.ties!==false?' (or tied)':''}`;
  else if(e.fac)s=`${e.of==='this'?'this card':'that card'} is ${e.fac}`;else s='?';
  if(e.atLeast!=null)s=`at least ${e.atLeast} of ${s}`;if(e.mul!=null)s=`${e.mul} per ${s}`;if(e.div!=null)s=`1 per ${e.div} of ${s}`;if(e.add!=null)s+=` + ${e.add}`;return s}
function condLabel(k){if(k&&typeof k==='object')return exprText(k);return CONDS[k||'']||String(k)}
// Activate abilities usable from hand / discard / purge pile / Classified (zoneAct abilities). Once per turn per card.
function zoneActs(c){if(!c||c.silenced||inPlay(c))return [];const z=zoneKey(c);return (def(c).rule.abilities||[]).filter(a=>a.on==='zoneAct'&&(a.zones||['discard']).includes(z))}
// R16: a zoneAct is only legal if it can actually do something: its condition holds, its cost is affordable, every step that needs a target has one
// (Ghosts: a card with a vote) and every "play" step has a District (Migrant Worker: one with a corporation). Optional (may) steps and area effects do not count.
function zoneActDoable(c,a,p){
  const x={p,card:c,d:-1,vars:{}};
  try{for(const s of a.do||[])for(const rs of resolveStep(s)){
    if(rs.if||rs.may)continue;
    if(rs.a==='play'){const t0=rs.tgt||'self';if(t0==='self'||t0==='last'){if(!G.districts.some((_,k)=>canPlayHere(p,k)&&(!rs.needCorp||G.districts[k].corps.length>0)))return false}}
    else if(rs.a==='moveZone'&&rs.tgt&&typeof rs.tgt==='object'&&!rs.from&&!rs.mass&&!rs.search&&!rs.multi&&!rs.each&&!rs.eachOwner&&rs.to!=='district'){
      const f=tgtFilter(x,rs.tgt,c2=>c2!==c);const zs=zonesOf(rs.tgt);let any=false;
      if(zs.includes('play'))any=allInPlay().some(f);
      for(const q of G.players){if(any)break;for(const [z,l] of [['hand',q.hand],['discard',q.discard],['purge',q.purged],['classified',q.classified],['deck',q.deck]])if(zs.includes(z)&&l.some(f)){any=true;break}if(!any&&zs.includes('top')&&q.deck.length&&f(q.deck[q.deck.length-1]))any=true}
      if(!any)return false}}}catch(e){}
  return true}
function zoneActOK(c,a,p){return (!a.if||cond(a.if,{p,card:c,d:-1}))&&canPay(p,a.pay)&&zoneActDoable(c,a,p)}
function canZoneAct(c,p){return c.owner===p.idx&&c.zaRound!==G.round&&zoneActs(c).some(a=>zoneActOK(c,a,p))}
async function useZoneAct(c,a,p){if(c.owner!==p.idx){log(`${p.name} can't activate ${def(c).name}: ${G.players[c.owner].name} controls it.`);return}if(c.zaRound===G.round||!zoneActOK(c,a,p)){log(`${p.name} can't use ${def(c).name}'s Activate right now.`);return}const u=p.ai?null:undoPoint(p,c);c.zaRound=G.round;log(`${p.name} activates ${def(c).name} from their ${ZKEYS[zoneKey(c)].toLowerCase()}.`);fireEvent('activated',{card:c,by:p.idx});await runAbility(c,{...a,on:'activate'},p,-1,{undo:u})}   // R16: cancelling the target before anything happened does not use up the once-per-turn Activate (undoPoint)
// Revealed cards: c.rev = {all:true} or {to:[player idx]}, with until 'turn' or 'zone' (cleared when the card changes zones).
// Cards with the seeZone hook (persistent "seeHidden") let their controller see Classified cards and the top of every deck.
function seesHidden(pi){if(!G||!G.districts||pi==null)return false;return modList('seeZone').some(([s])=>s.owner===pi)}
function canSee(c,pi){if(!c||pi==null)return false;if(c.owner===pi)return true;if(c.rev&&(c.rev.all||(c.rev.to||[]).includes(pi)))return true;
  if(seesHidden(pi)){const z=zoneKey(c);if(z==='classified'||z==='top')return true}return false}
function revealCard(c,toIdx,until){c.rev={all:toIdx==null,to:toIdx==null?[]:[toIdx],until:until||'zone'}}
// Corporations as targets: list, choose and fire the "targeted" event (a corporation counts as a card for that).
function corpList(x,s){const ok=[];G.districts.forEach((D,di)=>{if(s.where==='here'&&di!==x.d)return;D.corps.forEach(k=>{if(s.owner==='me'&&k.owner!==x.p.idx)return;if(s.owner==='opp'&&k.owner===x.p.idx)return;if(s.owner==='president'&&k.owner!==G.president)return;ok.push({D,k,di})})});return ok}
const corpLbl=o=>`${G.players[o.k.owner].name}'s corporation in ${o.D.name}`;
async function corpTargeted(x,o){const n0=G.pending.length;log(`${cn(x)} targets ${corpLbl(o)}.`);fireEvent('targeted',{corp:o.k,d:o.di,owner:o.k.owner,by:x.p.idx,src:x.card});if(G.pending.length>n0){const a0=G.actor;await flushPending();G.actor=a0}}
async function pickCorp(x,s,what){const pe=preTake('corp');if(pe){const o=pe.v;if(!o)return null;if(!o.D.corps.includes(o.k)){log(`${corpLbl({D:o.D,k:o.k})} is gone before the effect could happen, so the effect on it is canceled.`);return null}return {D:o.D,k:o.k,di:G.districts.indexOf(o.D)}}const ok=corpList(x,s);if(!ok.length){log('No corporation to target.');return null}const back=canBack(x)&&(ok.length>1||noneOK(x));const v=chose(x,await choose(`${cn(x)}: ${what} which corporation?`,ok.map((o,i)=>({label:esc(corpLbl(o)),value:i})).concat(declineOpts(x,back)),{auto:true,pick:{corps:ok.map(o=>[o.di,o.D.corps.indexOf(o.k)]),undo:back}}));const o=ok[v];if(!o)return null;await corpTargeted(x,o);return o.D.corps.includes(o.k)?o:null}
async function moveCorpTo(x,o){const okD=i=>i!==o.di&&G.districts[i].corps.length<corpCap(i);if(!G.districts.some((_,i)=>okD(i))){log('No District has room for that corporation.');return false}
  const d=await chooseD(`${cn(x)}: move ${esc(corpLbl(o))} to which District?`,okD,{kind:'district',harm:0,auto:true});o.D.corps.splice(o.D.corps.indexOf(o.k),1);G.districts[d].corps.push(o.k);setD(x,d);log(`${cn(x)} moves ${G.players[o.k.owner].name}'s corporation from ${o.D.name} to ${G.districts[d].name}.`);return true}
// Typed answers: a text box in a pop-up (works for online friends too). Card-name suggestions come from #cardNameList.
// Names of every card a player owns (bought or starting): deck, hand, discard, purge, Classified and in play. With duplicates.
function ownedNames(p){const L=[];for(const z of ['deck','hand','discard','purged','classified'])p[z].forEach(c=>L.push(def(c).name));allInPlay().filter(c=>c.owner===p.idx).forEach(c=>L.push(def(c).name));return L}
async function askText(p,title,ph,names){
  if(p.ai)return null;const a0=G.actor;G.actor=p.idx;window.__chooseText='';
  try{const v=await choose(title,[{label:'Guess',value:'__text',primary:true}],{html:`<input type="text" data-ans="1" list="cardNameList" ${names&&names.length?`data-names="${esc(names.join('|'))}" `:''}maxlength="60" placeholder="${esc(ph||'')}" autocomplete="off">`});
    if(v&&typeof v==='object'&&v.__text!=null)return v.__text;return window.__chooseText||''}finally{G.actor=a0}}
function cardByName(t){t=String(t||'').toLowerCase().replace(/[^a-z0-9]/g,'');if(!t)return null;return Object.values(CARDS).find(d=>d.name.toLowerCase().replace(/[^a-z0-9]/g,'')===t)||null}
function ensureNameList(){if(typeof document==='undefined'||document.getElementById('cardNameList'))return;const dl=document.createElement('datalist');dl.id='cardNameList';dl.innerHTML=[...new Set(Object.values(CARDS).map(d=>d.name))].sort().map(n=>`<option value="${esc(n)}">`).join('');document.body.append(dl)}
const ATKPLUS={'':'Printed Attack only',purged:'Attack = cards in your purge pile',discard:'Attack = cards in your discard',votes:'+1 Attack per vote on it'};
const WHO={me:'You',choose:'A player you choose',choose1v1:'A player you choose (always you in 1v1)',each:'Each player',opponents:'Each opponent',lastOwner:"Last target's controller",evBy:'The player the event is about',mostVP:'The player(s) with the most VP (ties all count)',leastVP:'The player(s) with the least VP (ties all count)',nonCtl:'Each player who does not control this District'};
const ON_VOTE={target:'A card (choose below)',allHere:'Every card here',bank:'One of your cards in play (you choose)'};
const ON_ATK={target:'A unit (choose below)',myUnits:'All your units',myUnitsHere:'Your units here',district:'All units in a District you choose',lastD:'All units in that District (chosen in an earlier step)',allHere:'All units here'};
const WHERE_CORP={here:'Here',choose:'A District you choose',each:'Each District'};
const ZONE_TO={hand:"Controller's hand",top:"Top of controller's deck",discard:"Controller's discard (a unit in play is killed)",classified:"Controller's Classified",purge:"Purge pile (purge it)",deck:"Shuffle into controller's deck"};
const NUM_SPECIAL=Object.fromEntries(Object.entries(NUM_ALIASES).map(([k,v])=>[k,v.label]));
const UNTIL={turn:'End of turn',leaves:'For good'};
// No ownership (owner's ruling): a card is its controller's (c.owner), in every zone. Only 'turn' control (printed "until the end of the turn") remembers who gets it back (c.retTo), while it stays in play.
function takeControl(t,p,until){const turn=until==='turn';if(t.owner===p.idx){if(!turn)delete t.retTo;return}
  if(!turn||t.retTo===p.idx)delete t.retTo;else if(t.retTo==null)t.retTo=t.owner;
  t.owner=p.idx;log(`${p.name} takes control of ${def(t).name}${turn?' until end of turn':''}.`)}
// After a whole deck is shuffled, no card's position (so no card's identity) in it is known.
function shuffleDeck(p){shuffle(p.deck);for(const c of p.deck){delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;if(c.rev)c.rev=null}}
function returnControl(){for(const d of G.districts)for(const c of d.cards)if(c.retTo!=null){c.owner=c.retTo;delete c.retTo;log(`${def(c).name} returns to ${G.players[c.owner].name}'s control.`)}}
const TGT_KIND={unit:'Unit',card:'Card'};
const TGT_WHERE={any:'Any District',here:'This District',other:'Another District'};
const TGT_OWNER={any:'Anyone',me:'You',opp:'An opponent',president:'The President',lastOwner:"That card's controller"};
const FACTIONS=['','Progressive','Fascist','Foreigner','Corporate','Conspiracy','Citizen','Cabal','Parasite','Child'];
// Conditions on the faction of "that card" (e.g. kill it if it is a Citizen, otherwise move it).
// 'lastFac:X' / 'lastNotFac:X' (COND_PREFIX in data/conditions.js): pattern -> {label,e} for a faction name.
const condPrefix=k=>{const i=String(k).indexOf(':');const P=i>0&&COND_PREFIX[k.slice(0,i)];return P?{label:P.label(k.slice(i+1)),e:P.e(k.slice(i+1))}:null};
FACTIONS.filter(Boolean).forEach(f=>{for(const k in COND_PREFIX)CONDS_BASE[k+':'+f]=COND_PREFIX[k].label(f)});

/* ============================================================
   PRIMITIVES: the only code that changes game state for card effects.
   PRIM.name = {cat, label, params (editor schema), run(x,s), text(s), ai:{w,harm,tags}}.
   Everything else (data/keywords.js: KEYWORDS + ACTION_ALIASES) is data built from these.
   ============================================================ */
const P_N=['n','num','Amount'],P_WHO=['who','who','Who'],P_TGT=['tgt','tgt','Target'];
const CATS={target:'Targeting',zone:'Zones (move cards)',resource:'Resources',stat:'Stats',status:'Status',control:'Control',create:'Create',info:'Information',flow:'Flow',game:'Game'};
const PRIM={};
const an=n=>/^[aeiou]/i.test(n)?'an':'a';
// target: choose a card (any zone), result in x.last. Everything that chooses game objects goes through pickT (arrows, target costs, "targeted" events).
// A faction named without "card" or "unit" also means corporations of that type (tgt.corps, Colin's rule): Crisis Actor, Deepfake's copy.
const typedCorps=(x,t)=>t&&t.corps?corpList(x,t).filter(o=>{const f=o.D.policy.f;return !!polYield(o.D.policy)&&(!t.faction||f===resF(t.faction,x.card,x))&&!(t.notFaction&&f===resF(t.notFaction,x.card,x))}):[];
// pickT that also offers those corporations: returns a card or {D,k,di}. With none of them it is pickT. byOwner: its controller gets the effect, so a bot only takes its own.
async function pickCardOrCorp(x,t,what,extra,byOwner){
  const pe=preTake('tc');
  if(pe){const o=pe.v;if(!typedCorps(x,t).some(q=>q.k===o.k)){log(`${corpLbl(o)} is no longer a legal target, so the effect on it is canceled.`);return null}return {D:o.D,k:o.k,di:G.districts.indexOf(o.D)}}
  const corps=typedCorps(x,t);
  if(!corps.length||(x.pre&&x.curStep&&x.pre.has(x.curStep)))return pickT(x,t,what,extra);
  const f=tgtFilter(x,t,extra),hid=noChoose(),cards=allInPlay().filter(c=>f(c)&&!hid(c));
  if(replacers('chooseTarget',{by:x.p.idx}).some(([c,a])=>a.restrict==='self'&&cards.includes(c)))return pickT(x,t,what,extra); // "all targets must target this card"
  const take=async o=>{await corpTargeted(x,o);if(!o.D.corps.includes(o.k))return null;showTarget(x,corpKey(o));return o};
  if(G.sim||(typeof isAI==='function'&&isAI(x.p))){
    const mine=o=>!byOwner||o===x.p.idx,good=corps.filter(o=>mine(o.k.owner));
    if(cards.some(c=>mine(c.owner)&&(def(c).act||entryActs(c).length||(byOwner&&cardGrants(c).length)||def(c).rule.abilities.some(a=>a.on==='phaseEnd')))||(!good.length&&cards.length))return pickT(x,t,what,extra);
    const o=good[0]||(noneOK(x)?null:corps[0]);commit(x);return o?take(o):null}
  const back=canBack(x);const v=chose(x,await choose(`${cn(x)}: choose a target that ${what}.`,[...cards.map(c=>({label:`${esc(def(c).name)} <span class="muted">(${esc(G.districts[districtOf(c)].name)})</span>`,value:c})),...corps.map(o=>({label:esc(corpLbl(o)),value:o})),...declineOpts(x,back)],{auto:false,pick:{undo:back,cards,corps:corps.map(o=>[o.di,o.D.corps.indexOf(o.k)]),corpVals:corps,...(x.card&&x.card.kind!=='policy'&&x.card.uid!=null?{src:x.card.uid}:{})}}));
  if(!v)return null;
  if(v.D)return take(v);
  const z0=zoneKey(v),d0=districtOf(v);await onTargeted(x,v);return zoneKey(v)===z0&&districtOf(v)===d0?v:null}
// The Activates granted to a card (Dove, Student Activist, Post Birth Abortion, a policy), and running one granted Activate for a copy.
const cardGrants=c=>c.silenced?[]:grantedActs(factionsOf(c),c);
const copyGrant=(c,[s,a],p,d,opt)=>runAbility(c,{on:'activate',do:a.do,quiet:a.quiet,polD:s.kind==='policy'?s.district:null},p,d,{...opt,copy:true});
// Copying a corporation: its District's resource and the Activates granted to its type (all of them, or the one chosen), for cp.
// Its own Activate stays unused and, like a copied card Activate, nothing counts as "activated".
async function copyCorp(x,o,cp,all){
  const d=G.districts.indexOf(o.D),gr=grantedActs([o.D.policy.f]),res=()=>sellYield(cp,o.D,1,true),grant=g=>copyGrant(g[0],g,cp,d,cp!==x.p?{req:true}:{});
  log(`${cn(x)}: ${cp.name} copies ${all?'all the Activates':'the Activate'} of ${corpLbl(o)}.`);
  await whileResolving([x.card],async()=>{const a0=G.actor;G.actor=cp.idx;try{
    let i=0;if(!all&&gr.length)i=await choose(`${cn(x)}: which Activate?`,[{label:`Gain ${yieldText(o.D.policy)}`,value:0,primary:true},...gr.map(([s,a],k)=>({label:`${esc(def(s).name)} grants: ${esc((a.do||[]).map(stepText).join(', then '))}`,value:k+1}))]);
    if(all){await res();for(const g of gr)await grant(g)}else if(i)await grant(gr[i-1]);else await res()
  }finally{G.actor=a0}})}
PRIM.target={cat:'target',label:'Target a card (later steps can use "That card")',params:[P_TGT],ai:{w:0,tags:['target']},pre:s=>!s.quiet,
  run:async(x,s)=>{if(s.tgt&&typeof s.tgt==='object'&&s.tgt.owner==='me'&&zonesOf(s.tgt).includes('top'))topCard(x.p);x.lastCorp=null;const t=s.tgt&&s.tgt.corps?await pickCardOrCorp(x,s.tgt,s.what||'is targeted',null,true):await pickT(x,s.tgt,s.what||'is targeted',null,s.quiet?{search:true}:{});x.did=!!t;if(t&&t.D){x.last=null;x.lastCorp=t;return}if(t){x.last=t;if(!s.silent)log(`${cn(x)} targets ${cardLabel(t)}.`)}}};
/* zone: ONE primitive moves cards between zones. kill = from play to discard, purge = to purge, draw = from top to hand ... */
const PILE={ // moves of whole piles / the top of a deck / cards of a hand (from>to)
  'top>hand':{who:(x,s)=>'draws '+num(x,s.n),run:async(x,s,q)=>{const g=drawCards(q,num(x,s.n));log(`${q.name} draws ${g} card(s) (${cn(x)}).`)}},
  'top>purge':{run:async(x,s,q)=>{let k=0;for(let i=0;i<num(x,s.n);i++){const c=topCard(q);if(!c)break;purge(c);k++}x.did=k>0}},
  'top>classified':{run:async(x,s,q)=>{let k=0;for(let i=0;i<num(x,s.n);i++){const c=topCard(q);if(!c||(s.cap&&q.classified.length>=s.cap))break;if(c&&clsBlocked(q,c,x))break;if(hasCant(c,'classify')){log(`${def(c).name} can't be Classified, so it stays on top of ${q.name}'s deck (${cn(x)}).`);break}removeCard(c);q.classified.push(c);zoneMoved(c,'classified');k++}if(k||!s.cap)log(`${q.name} classifies ${k} card(s) from the top of their deck (${cn(x)}).`);x.did=k>0}},
  'top>discard':{who:()=>'discards from the top of their deck',run:async(x,s,q)=>{let k=0;for(let i=0;i<num(x,s.n);i++){const c=topCard(q);if(!c)break;q.deck.pop();delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;q.discard.push(c);c.__from='top';zoneMoved(c,'discard');k++}log(`${q.name} discards ${k} card(s) from the top of their deck (${cn(x)}).`)}},
  'deck>discard':{who:()=>'puts their deck into their discard',run:async(x,s,q)=>{const moved=q.deck.splice(0);q.discard.push(...moved);moved.forEach(c=>{delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;c.__from='deck';zoneMoved(c,'discard')});log(`${q.name}'s deck goes into their discard (${cn(x)}).`)}},
  'discard>deck':{who:()=>'shuffles',run:async(x,s,q)=>{q.discard.forEach(c=>{delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy});const moved=q.discard.splice(0);q.deck.push(...moved);shuffleDeck(q);moved.forEach(c=>fxNote(c,'discard','deck'));log(`${q.name} shuffles their discard into their deck (${cn(x)}).`)}},
  'hand>purge':{run:async(x,s,q)=>{x.did=false;for(let i=0;i<num(x,s.n);i++){if(!q.hand.length)break;const y=q===x.p?x:fork(x,{must:true});const back=canBack(x);const c=chose(y,await choose(`${cn(x)}: purge which card from your hand?`,q.hand.map(c=>({label:esc(def(c).name),value:c})).concat(declineOpts(y,back)),{ai:{kind:'handCard',verb:'purge',harm:1},pick:{cards:q.hand,undo:back}}));if(!c)break;purge(c);x.did=true}}},
  'hand>discard':{who:(x,s)=>s.random?'discards at random':null,run:async(x,s,q)=>{
    if(s.random){for(let i=0;i<num(x,s.n)&&q.hand.length;i++){const c=q.hand[rnd(q.hand.length)];log(`${q.name} discards ${def(c).name} at random (${cn(x)}).`);await discardFromHand(c)}return}
    x.did=false;for(let i=0;i<num(x,s.n);i++){if(!q.hand.length)break;const y=q===x.p?x:fork(x,{must:true});const back=canBack(x);const c=chose(y,await choose(`${cn(x)}: discard which card from your hand?`,q.hand.map(c=>({label:esc(def(c).name),value:c})).concat(declineOpts(y,back)),{ai:{kind:'handCard',verb:'discard',harm:1},pick:{cards:q.hand,undo:back}}));if(!c)break;log(`${q.name} discards ${def(c).name} (${cn(x)}).`);await discardFromHand(c);x.did=true}}},
  // a shop card held in this District (policy rule shopSlots) goes to your deck/discard as if you bought it, free
  'slot>bought':{run:async(x,s,q)=>{const D=G.districts[x.d];let k=0;for(let i=0;i<num(x,s.n??1);i++){const id=D&&D.slot&&D.slot.shift();if(id==null)break;const z=placeBought(q,mk(id,q.idx));log(`${q.name} takes ${C(id).name} free from ${D.name} (${z==='discard'?'into discard':'on top of deck'}).`);k++}x.did=k>0}},
  // shop piles ($1 / $2 / $3+ / main deck): into your discard, or play the top card of one you choose under your control
  'shop>discard':{run:async(x,s,q)=>{const n=num(x,s.n);let k=0;for(let i=0;i<n;i++){const id=drawShopCost(+s.pile||1);if(id==null)break;const c=mk(id,q.idx);q.discard.push(c);c.__from='shop';zoneMoved(c,'discard');k++}log(`${q.name} puts ${k} card(s) from the $${+s.pile||1}${+s.pile>=3?"+":""} shop pile into their discard (${cn(x)}).`);x.did=k>0}},
  'shop>play':{run:async(x,s,q)=>{
    // R18: "the top card of any shop deck" = one of the face-up cards shown in the shop: the player picks one, it is played, and its slot stays empty until the shop is refilled at the end of the turn (exactly like a card that was bought).
    let id;if(s.pile==='choose'){if(!G.shop.length){log('The shop has no cards.');x.did=false;return}
      const back=canBack(x);const i=chose(x,await choose(`${cn(x)}: play which card from the shop?`,G.shop.map((cid,k)=>({label:`${esc(C(cid).name)} <span class="muted">($${G.campaign?campaignPrice(cid,k):C(cid).cost})</span>`,value:k})).concat(declineOpts(x,back)),{ai:{kind:'shopPlay'}}));
      if(i==null||!G.shop[i]){x.did=false;return}id=G.campaign?campaignTake(i):G.shop.splice(i,1)[0]}
    else{id=s.pile?drawShopCost(s.pile):drawShop();if(id==null){log('That shop deck is empty.');x.did=false;return}}
    const c=mk(id,q.idx);const d=await chooseDistrictCard(c,`${cn(x)}: play <b>${esc(def(c).name)}</b>, the shop card, in which District?`,i=>canPlayHere(q,i));if(d==null){if(G.campaign)campaignShopBack(id);else G.shop.push(id);x.did=false;return}if(G.campaign)campaignTag(c,q);c.faceUp=true;G.districts[d].cards.push(c);c.__from='shop';addPop(q,def(c).pop);onPlayed(c,d);
    log(`${q.name} plays ${def(c).name} from the shop into ${G.districts[d].name} (${cn(x)}).`);x.last=c;x.did=true;await activateNow(c,q)}}
};
async function movePile(x,s){const op=PILE[s.from+'>'+s.to];if(!op){log(`${cn(x)}: nothing to move.`);x.did=false;return}
  if(s.who&&s.who!=='me'&&s.who!=='choose')commit(x);   // 'each player ...' choices are required
  const w=op.who&&op.who(x,s);x.did=true;const L=w?await whoList(x,s.who,w):(s.who?await whoList(x,s.who,''):[x.p]);if(!L.length)x.did=false;for(const q of L)await op.run(x,s,q)}
// Move target card(s) one at a time: you choose the card, it goes to a zone.
async function moveTargets(x,s){
  if(s.each||s.eachOwner)commit(x);   // "for each player": every choice is required, so it can't be backed out of
  if(s.eachOwner){ // you choose one card of each player's; targets may have been chosen before the response window (x.preEach)
    x.did=false;const pre=x.preEach&&x.preEach.get(s);
    if(pre){x.preEach.delete(s);for(const r of pre){if(!r)continue;if(!findCard(r.c.uid)||zoneKey(r.c)!==r.z||districtOf(r.c)!==r.d||!inPlay(r.c)){log(`${cn(x)}: ${def(r.c).name} moved before the ability resolved, so that effect is canceled.`);continue}x.did=true;x.last=r.c;await sendTo(x,r.c,s.to||'hand')}return}
    for(const q of order(x.p.idx)){const t=await pickT(x,s.tgt,eachWhat(s,q),c=>c.owner===q.idx);if(t){x.did=true;x.last=t;await sendTo(x,t,s.to||'hand')}}return}
  if(s.each&&!x.__each){let any=false;const a0=G.actor;for(const q of order(x.p.idx)){const y=fork(x,{__each:true,__q:q});G.actor=q.idx;await PRIM.moveZone.run(y,s);any=any||y.did;x.last=y.last||x.last}G.actor=a0;x.did=any;return}
  const t=await pickT(x,s.tgt,s.what||'moves',x.__q?c=>c.owner===x.__q.idx:null,{...(s.force?{force:true}:{}),...(s.tgt&&s.tgt.quiet?{search:true}:{})});x.did=!!t;if(!t){x.last=null;return}x.last=t;
  if(!(await sendTo(x,t,s.to||'hand',false,s.ctl==='activator'?'activator':s.ctl==='controller')))x.did=false}
const eachWhat=(s,q)=>(s.what||'moves').replace('%q',esc(q.name));
// Area effect: every matching card goes to a zone (no targeting).
async function moveMass(x,s){
  const t=typeof s.tgt==='object'?s.tgt:{kind:'card',where:'any',owner:'any'};const d=s.pickD?await chooseDistrict(s.askD?`${cn(x)}: ${s.askD}`:`${cn(x)}: which District?`,undefined,{kind:'district',harm:+aiOf(s,'harm',0)||0}):null;if(d!=null)setD(x,d);
  const f=tgtFilter(x,t,null,true);const zs=zonesOf(t);const pool=[];
  if(zs.includes('play'))allInPlay().filter(c=>f(c)&&(d==null||unitIn(c,d))).forEach(c=>pool.push(c));
  for(const q of G.players)for(const [z,l] of [['hand',q.hand],['discard',q.discard],['purge',q.purged],['classified',q.classified],['deck',q.deck]])if(zs.includes(z))l.filter(f).forEach(c=>pool.push(c));
  if(zs.includes('top'))G.players.forEach(q=>{const c=topCard(q);if(c&&f(c)&&!pool.includes(c))pool.push(c)});
  let k=0;for(const c of [...new Set(pool)])if(await sendTo(x,c,s.to||'hand',true,s.ctl==='activator'?'activator':s.ctl==='controller'))k++;
  log(`${cn(x)}: ${k} card(s) go to ${(ZONE_TO[s.to||'hand']||'').replace(/ \(.*\)$/,'').toLowerCase()}.`);x.did=k>0}
// Search: pick cards from a deck/discard/etc and put them into a zone.
async function moveSearch(x,s){
  const t0=typeof s.tgt==='object'?s.tgt:{kind:'card',where:'any',owner:'me',zones:['deck','discard']};const n=num(x,s.n??1)||1,z=s.to||'hand';const got=[];
  const po=x.opt;
  for(let i=0;i<n;i++){x.opt=po||(n>=99&&got.length>=num(x,s.min||0));const t=await pickT(x,t0,`goes to ${(ZONE_TO[z]||z).replace(/ \(.*\)$/,'').toLowerCase()}`,c=>!got.includes(c),{search:true,...(s.force?{force:true}:{})});if(!t)break;got.push(t);x.last=t;await sendTo(x,t,z,true)}
  x.opt=po;
  if(zonesOf(t0).includes('deck'))for(const q of G.players)if(t0.owner!=='opp'||q!==x.p)if(q===x.p||t0.owner!=='me'){shuffleDeck(q)}
  log(`${x.p.name} searches and moves ${got.length} card(s) (${cn(x)}).`);x.did=got.length>=Math.max(1,num(x,s.min||0))}
// Move a card (or, with multi, several cards and corporations) to another District.
async function moveDistrict(x,s){
  if(!s.multi){const t=await pickT(x,s.tgt,'moves');x.did=!!t;if(!t)x.last=null;if(!t||!inPlay(t))return;x.last=t;const from=districtOf(t);const d=await chooseD(`${cn(x)}: move ${esc(def(t).name)} to which District?`,i=>i!==from);setD(x,d);removeCard(t);G.districts[d].cards.push(t);log(`${cardLabel(t)} moves (${cn(x)}).`);movedInPlay(t);return}
  const n=num(x,s.n);x.did=false;if(n<=0){log(`${cn(x)}: nothing to move.`);return}const picked=[];
  for(let i=0;i<n;i++){const f=tgtFilter(x,s.tgt||{kind:'card',where:'any',owner:'any'});
    const items=[...allInPlay().filter(c=>f(c)&&!picked.some(p=>p.c===c)).map(c=>({c,label:`${esc(def(c).name)} <span class="muted">(${esc(G.players[c.owner].name)}, ${esc(G.districts[districtOf(c)].name)})</span>`})),
      ...(s.corps===false?[]:corpList(x,{}).filter(o=>!picked.some(p=>p.o&&p.o.k===o.k)).map(o=>({o,label:`Corporation <span class="muted">(${esc(corpLbl(o))})</span>`})))];
    if(!items.length)break;
    const back=canBack(x);const v=chose(x,await choose(`${cn(x)}: pick target ${i+1} of ${n} to move`,[...items.map((it,j)=>({label:it.label,value:j})),...declineOpts(x,back,x.opt||picked.length?'Done picking':'None')]));if(v==null)break;
    const it=items[v];picked.push(it);if(it.c)await onTargeted(x,it.c);else await corpTargeted(x,it.o)}
  for(const it of picked){if(it.c){if(!inPlay(it.c))continue;const from=districtOf(it.c);const d=await chooseDistrict(`${cn(x)}: move ${esc(def(it.c).name)} to which District?`,i=>i!==from);removeCard(it.c);it.c.zgen=(it.c.zgen||0);G.districts[d].cards.push(it.c);log(`${cardLabel(it.c)} moves (${cn(x)}).`);movedInPlay(it.c);x.did=true}
    else if(it.o.D.corps.includes(it.o.k)){it.o.di=G.districts.indexOf(it.o.D);if(await moveCorpTo(x,it.o))x.did=true}}}
PRIM.moveZone={cat:'zone',label:'Move cards between zones (kill = play to discard, draw = deck to hand ...)',
  text:s=>{const z=(ZONE_TO[s.to||'hand']||s.to||'').replace(/ \(.*\)$/,'').toLowerCase();
    if(s.to==='district')return `move ${s.multi?nText(s.n)+' target cards and/or corporations':tgtText(s.tgt)} to another District`;
    if(s.from==='slot')return `take ${nText(s.n??1)} shop card(s) held here as if bought (free)`;
    if(s.from)return `move ${nText(s.n??1)} card(s) from ${({top:'the top of your deck',deck:'your deck',hand:'your hand',discard:'your discard',shop:'the shop'})[s.from]||s.from} to ${s.to==='bought'?'your deck/discard as if bought':z}`;
    if(s.search)return `choose ${nText(s.n??1)} ${massText(s.tgt,'card')} and put ${s.n===1||s.n==null?'it':'them'} into ${z}`;
    if(s.mass)return `put all ${massText(s.tgt,'cards in play')} into ${z}`;
    return `${s.to==='purge'?'purge':s.to==='discard'?'kill':'put'} ${tgtText(s.tgt)}${s.to==='purge'||s.to==='discard'?'':' into '+z}`},
  params:[P_TGT,['to','zone','Zone'],['each','check','Each player does it with a card of their own (if they have one)'],['force','check','Must choose a card if able (no None)']],ai:{w:s=>s.tgt==='self'?0.4:s.from==='top'&&s.to==='hand'?1.2:s.from==='shop'?(s.to==='play'?2:1.5):s.search?1.5:s.from?0.4:s.to==='district'?(s.multi?1.5:1):s.to==='purge'?1.5:s.to==='deck'?1:s.to==='discard'?2.5:1.5,
    harm:s=>(s.search||s.from||s.multi||s.tgt==='self'||s.tgt==='last'||(s.tgt&&s.tgt.owner==='me'&&['hand','play','bought'].includes(s.to||'hand')))?0:1,
    tags:s=>['move'],make:s=>s.to==='purge'?['purge']:s.to==='discard'?['kill']:s.to==='classified'?['cls']:[]},
  pre:s=>!(s.mass||s.search||s.from||s.multi||s.each||s.eachOwner),
  run:async(x,s)=>s.to==='district'?moveDistrict(x,s):s.from?movePile(x,s):s.mass?moveMass(x,s):s.search?moveSearch(x,s):moveTargets(x,s)};
// swap: you choose one of your cards in play; it goes on top of your deck and the top card of your deck is played in its District instead (face up, then activated).
PRIM.swap={cat:'zone',label:'Swap a card in play with the top card of its controller\'s deck',params:[P_TGT,['with','swapWith','With']],ai:{w:1,harm:1,tags:['move']},text:s=>`swap ${tgtText(s.tgt||'self')} with the top card of its controller's deck`,run:async(x,s)=>{
  x.did=false;const p=x.p;const t=await pickT(x,s.tgt,'is swapped',null,{search:true});if(!t||!inPlay(t))return;const n=topCard(p);if(!n)return;const di=districtOf(t),d=G.districts[di];
  removeCard(n);removeCard(t);resetCard(t);t.owner=p.idx;p.deck.push(t);if(typeof _ismLedgerSync==='function')_ismLedgerSync(t);fxNote(t,'play','top');n.faceUp=true;d.cards.push(n);addPop(p,def(n).pop);onPlayed(n,di);
  log(`${p.name} swaps ${def(t).name} for ${def(n).name} in ${d.name}.`);x.last=n;x.did=true;render();await flushPending();await activateNow(n,p);await flushPending()}};
PRIM.play={cat:'zone',label:'Play a card: put it in a District and activate it (choose the zones it comes from)',params:[P_TGT,P_N,['each','check','Once for each player, from their own cards'],['where','wherePlay','Into'],['ctl','ctl','Under whose control'],['needCorp','check','Only into a District with a corporation'],['force','check','Must play every card it can (no stopping early)']],ai:{w:0.4,tags:['play']},run:async(x,s)=>{
    x.did=false;const t0=s.tgt||'self';const n=num(x,s.n??1)||1;const players=s.each?order(x.p.idx):[null];const src=n>=99&&x.card&&inPlay(x.card)?x.card:null,srcGen=src&&(src.zgen||0);
    for(const q of players){for(let i=0;i<n;i++){
      if(typeof t0==='object'&&zonesOf(t0).includes('top'))(q?[q]:G.players).forEach(pp=>topCard(pp));
      const lo=typeof t0==='object'&&t0.owner==='lastOwner'&&x.last?lastCtl(x):null;const sa=G.actor;if(lo!=null)G.actor=lo;
      const isTop=typeof t0==='object'&&zonesOf(t0).includes('top');
      const m0=x.must;if(s.botAll&&x.p.ai)x.must=true; // a bot keeps to "take it if you can": no None on an "any number" play
      const t=await pickT(x,t0,'is played',c=>!inPlay(c)&&(!q||c.owner===q.idx)&&((!s.force&&(x.opt||isTop))||G.districts.some((_,k)=>(s.where!=='here'||k===x.d)&&canPlayHere(s.ctl==='you'||s.ctl==='mine'?x.p:G.players[c.owner],k)&&(!s.needCorp||G.districts[k].corps.length>0))),{...(s.force?{force:true}:{}),...(isTop?{noArrow:true}:{})});x.must=m0;if(!t){G.actor=sa;break}
      if(isTop){revealCard(t,null,'zone');if(!G.sim)render()}
      if(t.fromShop&&s.ctl==='you')t.owner=x.p.idx;   // a shop card belongs to whoever plays it (the auction winner), even if it can't be put into play
      const o=G.players[t.owner];
      const ctlP=s.ctl==='you'||s.ctl==='mine'?x.p:o;
      const okD=k=>(s.where!=='here'||k===x.d)&&canPlayHere(ctlP,k)&&(!s.needCorp||G.districts[k].corps.length>0);if(!G.districts.some((_,k)=>okD(k))){log(`${def(t).name}: no District it can be played into.`);G.actor=sa;break}
      const gn=x.gainNext;let gf=null;if(gn){const a1=G.actor;G.actor=x.p.idx;gf=await pickFaction(x,t,gn);G.actor=a1} // type first, so everything that looks at the card as it enters sees it
      const d=s.where==='here'?x.d:await (isTop?chooseDistrictCard(t,`${cn(x)}: top card of ${t.owner===x.p.idx?'your':esc(G.players[t.owner].name)+"'s"} deck is <b>${esc(def(t).name)}</b>. Play it in which District?`,okD):chooseDistrict(`${esc(def(t).name)}: play it in which District?`,okD));
      removeCard(t);resetCard(t);delete t.fromShop;t.faceUp=true;G.districts[d].cards.push(t);if(ctlP!==o)takeControl(t,ctlP,'leaves');if(gf)giveFaction(x,t,gn,gf);addPop(ctlP,def(t).pop);onPlayed(t,d);
      G.actor=sa;log(`${def(t).name} (${o.name}'s) is played into ${G.districts[d].name}${ctlP!==o?' under '+ctlP.name+"'s control":''} (${cn(x)}).`);x.last=t;x.did=true;await activateNow(t,ctlP);
      if(t0==='self'||t0==='last'||(src&&(!inPlay(src)||(src.zgen||0)!==srcGen)))break;}}
    if(!x.did&&t0!=='self')x.last=null;
  }};
/* resource: gain (negative = lose). Steal = gain + give:'me' (the other player loses it). */
PRIM.gain={cat:'resource',label:'Gain a resource ($, popularity, VP, votes; negative = lose)',params:[['res','res','Resource'],P_N,P_WHO],ai:{w:s=>s.res==='votes'?2:s.res==='money'?0.8:s.res==='pop'?(s.who&&s.who!=='me'&&!s.give&&!(+s.n<0)?-0.125:0.25):0.4,
    harm:s=>s.give||(typeof s.n==='number'&&s.n<0&&s.who&&s.who!=='me')?1:0,tags:s=>['resource'],make:s=>s.res==='money'?['money']:[]},run:async(x,s)=>{
  const n=num(x,s.n);
  if(s.res==='votes'){await placeVotes(x.p,n,cn(x),x.card&&x.card.kind==='policy');x.did=true;return}
  if(s.res==='vp'){x.p.vp+=n;log(`${x.p.name} gains ${n} VP (${cn(x)}).`);x.did=true;if(n>0&&G.vpWinner==null&&x.p.vp>=vpWin())G.vpWinner=x.p.idx;return}
  if(s.give){ // take from another player
    const L=await whoList(x,s.who==='me'?'choose':s.who,s.res==='money'?'loses $':'loses popularity');for(const q of L){if(q===x.p)continue;
      if(s.res==='money'){const k=Math.min(q.money,n);q.money-=k;x.p.money+=k;log(`${x.p.name} takes $${k} from ${q.name} (${cn(x)}).`)}
      else{addPop(q,-n);addPop(x.p,n);log(`${x.p.name} takes ${n} popularity from ${q.name} (${cn(x)}).`)}}x.did=L.length>0;return}
  if(s.res==='pop'){const L=await whoList(x,s.who,(n<0?'loses ':'gains ')+Math.abs(n)+' popularity');for(const q of L){addPop(q,n);log(`${q.name} ${n<0?'loses':'gains'} ${Math.abs(n)} popularity (${cn(x)}).`)}x.did=L.length>0;return}
  const L=await whoList(x,s.who,'gains $'+n);for(const q of L){if(G.campaign&&!G.campaign.features.money)continue;q.money+=n;log(`${q.name} gains $${n} (${cn(x)}).`);if(n>0&&x.card.kind!=='policy'&&!(x.ab&&x.ab.event==='gainMoney'))fireEvent('gainMoney',{card:x.card,by:q.idx,amount:n})}x.did=L.length>0}};
/* stat: counters on cards (Attack, votes, Entrench X) and corporation size */
PRIM.modify={cat:'stat',label:'Change a stat (Attack, votes, Entrench X) of cards',params:[['stat','stat','Stat'],P_N,['on','onAtk','On'],P_TGT,['faction','faction','Only faction']],ai:{w:s=>s.stat==='votes'?((s.remove||s.moveTo)?1.5:2):s.stat==='atk'?0.8:s.stat==='entX'?1:0.4,
    harm:s=>(s.stat==='votes'&&(s.remove||s.moveTo))||(s.stat==='atk'&&typeof s.n==='number'&&s.n<0)?1:0,tags:s=>['stat'],make:s=>s.stat==='corp'?['corp']:[]},
  pre:s=>((s.stat==='votes'||s.stat==='atk')&&s.on==='target')||s.stat==='entX'||(s.stat==='votes'&&(s.remove||s.moveTo)),
  run:async(x,s)=>{
  if(s.stat==='corp'){const ok=[];G.districts.forEach(D=>D.corps.forEach(k=>{if(k.owner===x.p.idx&&k.val<3)ok.push({D,k})}));x.did=false;if(!ok.length)return;const back=canBack(x)&&(ok.length>1||noneOK(x));const v=chose(x,await choose(`${cn(x)}: grow which corporation?`,ok.map((o,i)=>({label:`${esc(o.D.name)} (at ${o.k.val})`,value:i})).concat(declineOpts(x,back)),{auto:true,pick:{corps:ok.map(o=>[G.districts.indexOf(o.D),o.D.corps.indexOf(o.k)]),undo:back}}));if(v==null)return;ok[v].k.val+=num(x,s.n??1)||1;log(`${x.p.name} grows a corporation in ${ok[v].D.name} (${cn(x)}).`);x.did=true;return}
  if(s.stat==='entX'){const t=await pickT(x,s.tgt||'self','is Entrenched',inPlay,s.tgt&&s.tgt.quiet?{search:true}:{});x.did=!!t;if(!t)x.last=null;if(t){x.last=t;t.entX=Math.max(t.entX||0,num(x,s.n));log(`${cardLabel(t)} is Entrenched for ${num(x,s.n)} turn(s) (${cn(x)}).`)}return}
  if(s.stat==='votes'&&s.remove&&s.all){const cs=hereCards(x).filter(c=>votesOn(c)>0);x.did=false;for(const c of cs){const k=removeVotes(c,votesOn(c));x.did=true;log(`${cardLabel(c)} loses ${k} vote(s) (${cn(x)}).`)}if(!cs.length)log(`${cn(x)}: no votes here to remove.`);return}
  if(s.stat==='votes'&&s.remove){
    if(s.each&&!x.__each){let any=false;const a0=G.actor;for(const q of order(x.p.idx)){const y=fork(x,{__each:true,__q:q});G.actor=q.idx;await PRIM.modify.run(y,s);any=any||y.did}G.actor=a0;x.did=any;return}
    if(s.each){commit(x);x.did=false;for(let i=0;i<num(x,s.n);i++){const t=await pickT(x,s.tgt,'loses a vote',c=>votesOn(c)>0&&c.owner===x.__q.idx);if(!t)break;removeVotes(t,1);x.did=true;log(`${cardLabel(t)} loses 1 vote (${cn(x)}).`)}return}
    const t=await pickT(x,s.tgt,'loses votes',c=>votesOn(c)>0&&(!x.__q||c.owner===x.__q.idx));x.did=false;if(t){const k=removeVotes(t,num(x,s.n));if(k>0){x.did=true;log(`${cardLabel(t)} loses ${k} vote(s) (${cn(x)}).`)}else log(`${cardLabel(t)} has no vote to lose (${cn(x)}).`)}return}   // R5: did = a vote was really removed
  if(s.stat==='votes'&&s.moveTo==='self'){const t=await pickT(x,s.tgt,'loses votes',c=>c!==x.card&&votesOn(c)>0);x.did=!!t;if(t&&inPlay(x.card)){const k=removeVotes(t,num(x,s.n));log(`${cn(x)} moves ${k} vote(s) from ${cardLabel(t)}.`);addVotes(x.card,k)}return}
  if(s.stat==='votes'){
    const n=num(x,s.n);x.did=false;
    if(s.on==='bank'){await placeVotes(x.p,n,cn(x),x.card&&x.card.kind==='policy');x.did=true;return}
    let cs=[];if(s.on==='self'){if(inPlay(x.card))cs=[x.card]}else if(s.on==='allHere'){cs=onceOnly(x,hereCards(x).filter(c=>!s.faction||factionsOf(c).includes(resF(s.faction,x.card,x))))}else{const t=await pickT(x,s.tgt,`gets ${n} vote(s)`);if(t)cs=[t]}
    cs.forEach(c=>{log(`${cardLabel(c)} gains ${n} vote(s) (${cn(x)}).`);addVotes(c,n)});x.did=cs.length>0;return}
  const n=num(x,s.n);let cs=[];const f=c=>!s.faction||factionsOf(c).includes(resF(s.faction,x.card,x));
  if(s.on==='self'){if(inPlay(x.card))cs=[x.card]}
  else if(s.on==='myUnits')cs=allInPlay().filter(c=>c.owner===x.p.idx&&isUnit(c)&&f(c));
  else if(s.on==='myUnitsHere')cs=hereCards(x).filter(c=>c.owner===x.p.idx&&isUnit(c)&&f(c));
  else if(s.on==='allHere')cs=hereCards(x).filter(c=>isUnit(c)&&f(c));
  else if(s.on==='lastD'){cs=getD(x)!=null?cardsAt(getD(x)).filter(c=>c.faceUp&&isUnit(c)&&f(c)):[]}
  else if(s.on==='district'){const d=await chooseD(`${cn(x)}: all units in which District get ${n>0?'+':''}${n} Attack?`,undefined,{kind:'district',harm:n<0?1:0});setD(x,d);cs=cardsAt(d).filter(c=>c.faceUp&&isUnit(c)&&f(c))}
  else{const t=await pickT(x,s.tgt,`gets ${n>0?'+':''}${n} Attack`,isUnit,s.tgt&&s.tgt.quiet?{search:true}:{});if(t)cs=[t]}
  if(['myUnitsHere','allHere','lastD','district'].includes(s.on))cs=onceOnly(x,cs);
  cs=cs.filter(isUnit);const got=cs.filter(c=>gainAtk(c,n));if(got.length)log(`${cn(x)}: ${got.map(c=>def(c).name).join(', ')} ${n>0?'+':''}${n} Attack.`);x.did=cs.length>0}};
/* status: flags on cards, players or the game */
PRIM.setStatus={cat:'status',label:'Set a status (silenced, can activate again, Entrenched, can\'t ...)',params:[['status','status','Status'],P_TGT],ai:{w:s=>({silenced:1.2,activated:1,entrenched:1,skipDiscard:1,corpChoice:1})[s.status]||0.4,harm:s=>s.status==='silenced'||s.status==='entrenched'?1:0,deny:s=>s.status==='silenced'?'silence':null,tags:s=>['status']},
  pre:s=>['silenced','activated','entrenched','faction'].includes(s.status),
  run:async(x,s)=>{switch(s.status){
  case 'silenced':{const ai=G.players[G.actor!=null?G.actor:x.p.idx]?.ai;const t=await pickT(x,s.tgt,'is silenced',ai?silenceable:null);x.did=!!t;if(!t)x.last=null;if(t){x.last=t;t.silenced=true;log(`${cardLabel(t)} loses all abilities and Entrenched until end of turn (${cn(x)}).`)}return}
  case 'activated':{const t=await pickT(x,s.tgt,'can activate again',c=>inPlay(c)&&c.activated);x.did=!!t;if(t){t.activated=false;t.usedAct=null;t.exclUsed=false;log(`${cardLabel(t)} can be activated again (${cn(x)}).`)}return}
  case 'entrenched':{const t=await pickT(x,s.tgt,'loses Entrenched',inPlay);x.did=!!t;if(!t)x.last=null;if(t){x.last=t;t.entX=0;t.keep=false;log(`${cardLabel(t)} loses Entrenched (${cn(x)}).`)}return}
  case 'skipDiscard':{const L=await whoList(x,s.who,'may skip discarding next clean up');for(const q of L){q.skipDiscard=true;log(`${q.name} may skip discarding next clean up (${cn(x)}).`)}x.did=L.length>0;return}
  case 'corpChoice':{const L=await whoList(x,s.who,'chooses what their corporations give');for(const q of L){q.corpChoice=true;log(`${q.name} chooses what resources their corporations give until end of turn (${cn(x)}).`)}x.did=L.length>0;return}
  case 'cant':{const t=await pickT(x,s.tgt||'self','gets a Can\'t');x.did=!!t;if(!t){x.last=null;return}x.last=t;t.cants=t.cants||{};t.cants[s.cant||'targetOpp']=s.dur==='perm'?'perm':'turn';log(`${cardLabel(t)}: ${CANTS[s.cant||'targetOpp'].toLowerCase()}${s.dur==='perm'?' while in play':' until end of turn'} (${cn(x)}).`);return}
  case 'faction':{const t=await pickT(x,s.tgt||'self','gains '+(s.gfac==='choose'?'a faction type':(s.gfac||'Fascist')));x.did=!!t;if(!t)x.last=null;if(t){x.last=t;giveFaction(x,t,s,await pickFaction(x,t,s))}return}
  case 'noTargetUnits':{G.noTgtUnits=true;log(`Until end of turn, units can't be targeted (${cn(x)}).`);x.did=true;return}
  }x.did=false}};
// The faction type a gainFaction step gives card t (asking if "You choose"), and giving it.
const pickFaction=async(x,t,s)=>s.gfac==='choose'?await choose(`${cn(x)}: which faction type does ${esc(def(t).name)} gain?`,FACTIONS.filter(Boolean).map(f=>({label:f,value:f}))):(s.gfac||'Fascist');
function giveFaction(x,t,s,f){const k=s.dur==='perm'?'extraFac':'extraFacTurn';t[k]=t[k]||[];if(!t[k].includes(f))t[k].push(f);log(`${cardLabel(t)} gains the ${f} faction type${s.dur==='perm'?' while in play':' until end of turn'} (${cn(x)}).`)}
/* control: take a card over */
PRIM.control={cat:'control',label:'Take control of target card',params:[P_TGT,['until','until','Until']],ai:{w:2.5,harm:1,tags:['control']},pre:s=>true,run:async(x,s)=>{const t=await pickT(x,s.tgt,'switches to your side',c=>inPlay(c)&&c.owner!==x.p.idx);x.did=!!t;if(!t)x.last=null;if(t){x.last=t;takeControl(t,x.p,s.until||'turn')}}};
// PEPE: the District's controller is read when this resolves; nobody in control (a tie) or already theirs: nothing happens.
PRIM.giveControl={cat:'control',label:"The District's controller gains control of target card (for good)",params:[P_TGT],ai:{w:0,harm:0},run:async(x,s)=>{const t=await pickT(x,s.tgt||'self','goes to whoever controls its District',c=>inPlay(c));x.did=false;if(!t||!inPlay(t)){x.last=null;return}x.last=t;const w=controller(districtOf(t));if(w==null||w===t.owner)return;takeControl(t,G.players[w],'leaves');x.did=true}};
/* create: new cards (the token, or a copy of "that card") and corporations */
PRIM.createCard={cat:'create',label:'Create a card (the token, or a copy of that card) in a zone',params:[['to','zoneNew','Into'],['where','wherePlay','District'],P_WHO,['later','check','Activate it after the effect has finished (queued)'],P_N],ai:{w:1.5,tags:['create']},run:async(x,s)=>{
  const tk=CARDS[s.id||TOKEN_ID];const L=await whoList(x,s.who,tk?`plays ${an(tk.name)} ${tk.name}`:'gets a card');const n=s.n==null?1:num(x,s.n);for(const q of L)for(let k=0;k<n&&!G.over;k++){
    if(s.who==='evBy'&&!spawnAllowed())break; // (AI OVERLORDS) a chain that would never end is stopped
    if(s.to==='play'&&s.n!=null&&!G.districts.some((_,i)=>canPlayHere(q,i))){log(`${q.name} has no District to play it in.`);break}
    const id=s.copy==='last'?(x.last&&x.last.id):(s.id||TOKEN_ID);if(!id)continue;const c=mk(id,q.idx);const nm=def(c).name,art=an(nm);
    if(s.to==='play'){const here=s.where==='here'&&x.d>=0;const a0=G.actor;if(s.who==='evBy')G.actor=q.idx;const d=here?x.d:await chooseD(`${esc(q.name)} plays ${art} ${nm}: which District?`,i=>canPlayHere(q,i));G.actor=a0;c.faceUp=true;G.districts[d].cards.push(c);addPop(q,def(c).pop);c.__new=true;onPlayed(c,d);log(`${q.name} plays ${art} ${nm} in ${G.districts[d].name} (${cn(x)}).`);if(s.later)G.pending.push({c,fn:c=>activateNow(c,G.players[c.owner])});else await activateNow(c,q)}
    else if(s.to==='deck'){q.deck.push(c);shuffleDeck(q);log(`${art==='an'?'An':'A'} ${nm} is shuffled into ${q.name}'s deck (${cn(x)}).`)}
    else{const z={hand:q.hand,deckTop:q.deck,discard:q.discard}[s.to||'discard'];z.push(c);log(s.copy?`${q.name} puts a copy of ${nm} in their ${s.to==='deckTop'?'deck':s.to||'discard'} (${cn(x)}).`:`${q.name} gets ${art} ${nm} (${cn(x)}).`)}}
  x.did=L.length>0}};
// AI tokens played because a card gained votes: a token that itself gains a vote as it arrives (Education Camp) would go on forever.
const SPAWN_MAX=30;
function spawnAllowed(){const k=G.aiSpawn&&G.aiSpawn.round===G.round?G.aiSpawn:(G.aiSpawn={round:G.round,n:0});if(k.n>=SPAWN_MAX){if(k.n===SPAWN_MAX){log(`No more than ${SPAWN_MAX} AI can be played this way in one turn.`);k.n++}return false}k.n++;return true}
const corpRoom=i=>corpCap(i)>0&&G.districts[i].corps.length<corpCap(i);
PRIM.createCorp={cat:'create',label:'Create corporations',params:[P_N,['where','whereCorp','Where']],ai:{w:2,tags:['corp'],make:['corp']},run:async(x,s)=>{
    const n=num(x,s.n);let ds=[];
    if(s.where==='each')ds=G.districts.map((_,i)=>i);else if(s.where==='choose'){ds=[await chooseD(`${cn(x)}: create a corporation in which District?`,corpRoom,{kind:'district',harm:0,auto:true})];if(ds[0]!=null)setD(x,ds[0])}else ds=[x.d>=0?x.d:await chooseDistrict(`${cn(x)}: create a corporation in which District?`,corpRoom,{kind:'district',harm:0,auto:true})];
    ds=ds.filter(d=>d!=null);if(!ds.length){log('No District has room for a corporation.');x.did=false;return}
    for(const d of ds)for(let i=0;i<n;i++)createCorp(x.p,d);x.did=true}};
/* zone (corporations): destroy / move */
PRIM.destroyCorp={cat:'zone',label:'Destroy target corporation (removed from play)',params:[['where','whereCorpT','Where'],['owner','ownerCorp','Whose']],ai:{w:2,harm:1,tags:['corp']},run:async(x,s)=>{
    x.did=false;const o=await pickCorp(x,s,'destroy');if(!o)return;o.D.corps.splice(o.D.corps.indexOf(o.k),1);log(`${cn(x)} destroys ${G.players[o.k.owner].name}'s corporation in ${o.D.name}.`);x.did=true;fireEvent('corpDestroyed',{d:o.di,owner:o.k.owner,by:x.p.idx,src:x.card})}};
PRIM.stealCorp={cat:'control',label:"Take control of target corporation (an opponent's)",params:[['where','whereCorpT','Where']],ai:{w:2.5,harm:1,tags:['corp','control']},run:async(x,s)=>{
    x.did=false;const o=await pickCorp(x,{where:s.where,owner:'opp'},'steal');if(!o)return;const was=G.players[o.k.owner].name;o.k.owner=x.p.idx;log(`${cn(x)}: ${x.p.name} takes control of ${was}'s corporation in ${o.D.name}.`);x.did=true}};
PRIM.moveCorp={cat:'zone',label:'Move target corporation to another District',params:[['where','whereCorpT','Where'],['owner','ownerCorp','Whose']],ai:{w:1,tags:['corp']},run:async(x,s)=>{x.did=false;const o=await pickCorp(x,s,'move');if(o)x.did=await moveCorpTo(x,o)}};
// Adderall: "move target unit or corporation you control" - one click on the unit or the corporation, no which-kind prompt.
// ucPick: choose the unit (card) or corporation ({D,k,di}) to move; returns null when there is none / nothing chosen.
async function ucPick(x){
  const tg={kind:'unit',where:'any',owner:'me'};const f=tgtFilter(x,tg);const units=allInPlay().filter(f),corps=corpList(x,{owner:'me'});
  const asBot=G.sim||(typeof isAI==='function'&&isAI(x.p));
  if(!units.length&&!corps.length){log(`${cn(x)}: no unit or corporation to move.`);return null}
  if(!corps.length||(units.length&&asBot)){const t=await pickT(x,tg,'moves');return t||null}
  if(!units.length)return await pickCorp(x,{owner:'me'},'move');
  const back=canBack(x);const v=chose(x,await choose(`${cn(x)}: click the unit or corporation to move`,[...units.map(c=>({label:`${esc(def(c).name)} <span class="muted">(${esc(G.districts[districtOf(c)].name)})</span>`,value:c})),...corps.map(o=>({label:esc(corpLbl(o)),value:o})),...declineOpts(x,back)],{auto:false,pick:{undo:back,cards:units,corps:corps.map(o=>[o.di,o.D.corps.indexOf(o.k)]),corpVals:corps,...(x.card&&x.card.kind!=='policy'&&x.card.uid!=null?{src:x.card.uid}:{})}}));
  if(!v)return null;
  if(v.D){await corpTargeted(x,v);return v.D.corps.includes(v.k)?v:null}
  const z0=districtOf(v);await onTargeted(x,v);return inPlay(v)&&districtOf(v)===z0?v:null}
PRIM.moveUnitOrCorp={cat:'zone',label:'Move target unit or corporation you control to another District (the player clicks the one to move)',params:[],ai:{w:1,tags:['move','corp']},run:async(x,s)=>{
  x.did=false;const pe=preTake('uc');let it;
  if(pe){it=pe.v;if(!it)return;if(it.D){if(!it.D.corps.includes(it.k)){log(`${corpLbl({D:it.D,k:it.k})} is gone before the effect could happen, so the effect on it is canceled.`);return}it={D:it.D,k:it.k,di:G.districts.indexOf(it.D)}}else if(!inPlay(it)){log(`${def(it).name} left before the effect could happen, so the effect on it is canceled.`);return}}
  else it=await ucPick(x);
  if(!it)return;
  if(it.D){x.did=await moveCorpTo(x,it);return}
  x.last=it;const from=districtOf(it);const d=await chooseD(`${cn(x)}: move ${esc(def(it).name)} to which District?`,i=>i!==from);if(d==null)return;x.did=true;setD(x,d);removeCard(it);G.districts[d].cards.push(it);log(`${cardLabel(it)} moves (${cn(x)}).`);movedInPlay(it)}};
/* info */
PRIM.reveal={cat:'info',label:'Reveal target card (any zone)',params:[P_TGT,['to','revTo','Reveal to'],['until','revUntil','Until']],ai:{w:0.3,tags:['info']},run:async(x,s)=>{const t=await pickT(x,s.tgt,'is revealed');x.did=!!t;if(!t){x.last=null;return}x.last=t;revealCard(t,s.to==='me'?x.p.idx:null,s.until||'zone');log(`${cn(x)} reveals ${def(t).name}${s.to==='me'?' to '+x.p.name:''}.`)}};
PRIM.choose={cat:'info',label:'Choose something (a card type, a card name, a District, a number, a player) and remember it in a variable ("var:name")',params:[['what','chooseWhat','Choose'],['from','nameFrom','Suggest names from'],['as','text1','Remember as'],['scope','varScope','Kept on'],['not','factionNot','Not allowed']],ai:{w:0,tags:['info']},text:s=>`choose ${({faction:'a card type'+(s.not?' other than '+s.not:''),cardName:'a card name',district:'a District',number:'a number',player:'a player'})[s.what||'cardName']} (called "${s.as||({district:'district',cardName:'named',faction:'type'}[s.what||'cardName']||s.what)}"${s.scope==='card'?', kept while this card is in play':''})`,run:async(x,s)=>{
  const what=s.what||'cardName',nm=s.as||({district:'district',cardName:'named',faction:'type'}[what]||what),sc=s.scope;
  if(what==='district'){const d=await chooseDistrict(`${cn(x)}: choose a District.`);setVar(x,nm,d,sc);log(`${cn(x)}: ${G.districts[d].name} is chosen.`);x.did=true;return}
  if(what==='faction'){const o=x.p;const opts=FACTIONS.filter(f=>f&&f!==s.not);let f;
    if(o.ai){const cnt=f=>[...allInPlay().filter(k=>k.owner===o.idx&&k!==x.card),...o.hand].filter(k=>factionsOf(k).includes(f)).length;f=opts.slice().sort((a,b)=>cnt(b)-cnt(a))[0]}
    else{const a0=G.actor;G.actor=o.idx;f=await choose(`${esc(o.name)}: choose a card type for ${esc(cn(x))}`,opts.map(f=>({label:f,value:f})));G.actor=a0}
    setVar(x,nm,f,sc);log(`${o.name} chooses ${f} for ${cn(x)}.`);x.did=true;return}
  if(what==='number'){const lo=num(x,s.min??0),hi=num(x,s.max??10);const v=await choose(`${cn(x)}: choose a number`,Array.from({length:Math.max(1,hi-lo+1)},(_,i)=>({label:String(lo+i),value:lo+i,primary:i===0})));setVar(x,nm,v,sc);x.did=true;return}
  if(what==='player'){const back=canBack(x);const q=chose(x,await choosePlayer(`${cn(x)}: choose a player.`,undefined,null,declineOpts(x,back)));if(q)await onPlayerTargeted(x,q);setVar(x,nm,q?q.idx:null,sc);x.did=!!q;return}
  ensureNameList();let nme;const own=s.from==='mine'?ownedNames(x.p):null;   // from:'mine' = only cards this player owns (any zone)
  if(x.p.ai){const cnt={};(own||x.p.deck.map(c=>def(c).name)).forEach(n=>cnt[n]=(cnt[n]||0)+1);nme=Object.entries(cnt).sort((a,b)=>b[1]-a[1])[0]?.[0]||CARDS[STARTER_IDS[0]].name}
  else nme=await askText(x.p,`${cn(x)}: name a card`,'Type a card name',own?[...new Set(own)].sort():null);
  const d=cardByName(nme),nv=d?d.name:String(nme||'').trim();setVar(x,nm,nv,sc);log(`${x.p.name} names "${nv}"${d||!nv?'':' (not a card in the game)'} (${cn(x)}).`);x.did=!!nv}};
PRIM.set={cat:'info',label:'Set a variable to a value (a number, an expression, or another variable)',params:[['as','text1','Variable'],['value','num','Value'],['scope','varScope','Kept on']],ai:{w:0,tags:['info']},text:s=>`set "${s.as||'value'}" to ${nText(s.value)}`,run:async(x,s)=>{
  const v=s.value&&typeof s.value==='object'?cx(s.value,'n')(x):typeof s.value==='string'&&s.value.startsWith('var:')?getVar(x,s.value.slice(4)):typeof s.value==='string'&&!/^count:/.test(s.value)&&!NUM_ALIASES[s.value]&&isNaN(+s.value)?s.value:num(x,s.value);
  setVar(x,s.as||'value',v,s.scope);x.did=true}};
PRIM.manual={cat:'info',label:'Do by hand (shows the text)',params:[['text','text','Text']],ai:{w:0,tags:['manual']},run:async(x,s)=>{await choose(`${cn(x)}: do this by hand`,[{label:'OK',value:1,primary:true}],{html:`<p>${fill(esc(s.text||''))}</p><p class="muted">The game doesn't run this part. Use the card tools and the Tools button.</p>`})}};
/* flow */
// s.n: how many different options are chosen (Space Laser: two). They are all chosen first, then carried out in the order chosen.
const modeTitle=(x,n,k)=>n>1?`${cn(x)}: choose mode ${k+1} of ${n}`:`${cn(x)}: choose one`;
const askMode=(x,o,can,n,k)=>choose(modeTitle(x,n,k),can.map(i=>({label:esc(o[i].label||'Option '+(i+1)),value:i})),{ai:{kind:'chooseOne'},auto:!!G.campaign});
// A later mode chosen before the response window stays good when an earlier mode of the same ability only moved its card to another District.
async function keepAimed(x,later,run){
  const ok=[];for(const s of later){const r=x.pre&&x.pre.get(s);if(r&&findCard(r.c.uid)&&zoneKey(r.c)===r.z&&districtOf(r.c)===r.d)ok.push(r)}
  await run();for(const r of ok)if(findCard(r.c.uid)&&zoneKey(r.c)===r.z)r.d=districtOf(r.c)}
PRIM.chooseOne={cat:'flow',label:'Choose one of…',params:[['options','options','Options']],ai:{w:0,tags:['flow'],branch:'best'},run:async(x,s)=>{const o=s.options||[];if(!o.length)return;let can=G.campaign?campaignOptions(x.p,o):o.map((_,i)=>i);if(!can.length){x.did=false;return}const n=Math.min(s.n||1,can.length),picks=[];
  for(let k=0;k<n;k++){const pe=preTake('m');const i=pe&&can.includes(pe.v)?pe.v:await askMode(x,o,can,n,k);if(G.over)return;if(i==null||!o[i])break;picks.push(i);can=can.filter(j=>j!==i)}
  for(let k=0;k<picks.length&&!G.over;k++)await keepAimed(x,picks.slice(k+1).flatMap(i=>o[i].do||[]),()=>runSteps(x,o[picks[k]].do||[]))}};
PRIM.forEach={cat:'flow',label:'For each District (or each player): do these steps there ("here" = that District; for players, "you" = that player)',params:[['over','forOver','For each'],['who','who','Which players'],['other','check','Skip this District (the other Districts only)']],ai:{w:0,tags:['flow']},
  text:s=>s.over==='players'?`for ${whoText(s.who||'each')}: ${(s.do||[]).map(stepText).join(', then ')||'nothing'}`:`for each ${s.other?'other ':''}District: ${(s.do||[]).map(stepText).join(', then ')||'nothing'}`,
  run:async(x,s)=>{
  if(s.over==='players'){const a0=G.actor;for(const q of await whoList(x,s.who||'each','')){if(G.over)break;G.actor=q.idx;await runSteps(fork(x,{p:q}),s.do||[])}G.actor=a0;return}
  const d0=x.d,ds0=getD(x),o0=x.once;x.once=new Set();for(let i=0;i<G.districts.length;i++){if(s.other&&i===d0)continue;x.d=i;setD(x,i);await runSteps(x,s.do||[]);if(G.over)break}x.d=d0;setD(x,ds0);x.once=o0}};
PRIM.inDistrict={cat:'flow',label:'Do these steps in that District (chosen in an earlier step; "here" = there)',params:[],ai:{w:0,tags:['flow']},run:async(x,s)=>{if(getD(x)==null){log(`${cn(x)}: no District was chosen.`);x.did=false;return}const d0=x.d;x.d=getD(x);await runSteps(x,s.do||[]);x.d=d0}};
PRIM.byDistrict={cat:'flow',label:'Depends on the District (A / B / C)',params:[['A','steps','District A'],['B','steps','District B'],['C','steps','District C']],ai:{w:0,tags:['flow'],branch:'avg'},run:async(x,s)=>{const k='ABC'[x.d];if(k&&s[k]){log(`${cn(x)}: ${G.districts[x.d].name} is District ${k}.`);await runSteps(x,s[k])}}};
PRIM.repeat={cat:'flow',label:'You may pay (purge this card) to repeat the ability',params:[],ai:{w:0,tags:['flow'],make:['purge']},run:async(x,s)=>{if(!inPlay(x.card)||x.again>5)return;if(await yesno(`Purge ${esc(def(x.card).name)} to Activate again?`)){purge(x.card);x.again=(x.again||0)+1;await runSteps(x,x.ab.do)}}};
// A card being copied or reused (and the card doing it) can't be copied or reused again until that resolves, or the two recurse forever.
const isResolving=c=>!!(G.__resolving&&c&&G.__resolving.includes(c.uid));
async function whileResolving(cards,fn){const L=G.__resolving||(G.__resolving=[]);const n=L.length;for(const c of cards)if(c&&c.uid!=null)L.push(c.uid);try{return await fn()}finally{L.length=n;if(!n&&G.__resolving===L)delete G.__resolving}}
PRIM.activate={cat:'flow',label:"Activate target card's Activate (or Phase End) ability",params:[P_TGT,['reuse','check','Even if it was already activated this turn'],['copy','check','Copy it: you control the effect and the card stays unused'],['byOwner','check',"The card's controller copies it (they pay, choose and gain)"],['all','check','Copy all its abilities of that kind, not just one']],ai:{w:1,tags:['flow']},run:async(x,s)=>{
  const compel=p=>x.req||p!==x.p?{req:true}:{}; // another player made to use an ability has to carry it out (no None)
  if(s.which==='phaseEnd'){
    const t=await pickT(x,s.tgt,'triggers its Phase End',c=>inPlay(c)&&!((s.reuse||s.copy)&&isResolving(c))&&!c.silenced&&def(c).rule.abilities.some(a=>a.on==='phaseEnd')&&(s.reuse||s.copy||c.peRound!==G.round));x.did=!!t;if(!t){x.last=null;return}if((s.reuse||s.copy)&&isResolving(t)){x.did=false;return}x.last=t;
    if(s.copy){const cp=s.byOwner?G.players[t.owner]:x.p;log(`${cn(x)}: ${cp.name} copies the Phase End of ${cardLabel(t)}.`);const d=s.byOwner?districtOf(t):x.d>=0?x.d:districtOf(t);await whileResolving([x.card,t],async()=>{for(const ab of def(t).rule.abilities.filter(a=>a.on==='phaseEnd'))await runAbility(t,ab,cp,d,compel(cp))});return}
    log(`${cn(x)} triggers the Phase End of ${cardLabel(t)}${s.reuse?' (even if already triggered)':''}.`);if(s.reuse)await whileResolving([x.card,t],()=>runTrigger(t,'phaseEnd'));else await runTrigger(t,'phaseEnd');return}
  const cpOf=c=>s.copy&&!s.byOwner?x.p:G.players[c.owner];
  if(s.tgt==='last'&&x.lastCorp){const o=x.lastCorp;x.did=o.D.corps.includes(o.k);if(x.did)await copyCorp(x,o,s.byOwner?G.players[o.k.owner]:x.p,s.all);return}
  const has=c=>!!(def(c).act||entryActs(c).length||(s.copy&&s.all&&cardGrants(c).length)); // "copies all its Activates" includes granted ones
  const t=await pickCardOrCorp(x,s.tgt,'is activated',c=>inPlay(c)&&!((s.reuse||s.copy)&&isResolving(c))&&has(c)&&(s.reuse||s.all||!c.activated)&&(s.all||actPayable(c,cpOf(c))),s.byOwner);x.did=!!t;if(t&&t.D){x.last=null;await copyCorp(x,t,s.byOwner?G.players[t.k.owner]:x.p,s.all);return}if(!t){x.last=null;return}x.last=t;if(!inPlay(t)||!has(t)||(!s.reuse&&!s.all&&t.activated)||((s.reuse||s.copy)&&isResolving(t))){x.did=false;return}
  if(s.copy&&s.all){const cp=cpOf(t);log(`${cn(x)}: ${cp.name} copies all the Activates of ${cardLabel(t)}.`);const gr=cardGrants(t);await whileResolving([x.card,t],async()=>{for(const ab of [...entryActs(t),...def(t).acts||[]])await runAbility(t,ab,cp,districtOf(t),{...compel(cp),copy:true});for(const g of gr)await copyGrant(t,g,cp,districtOf(t),compel(cp))});return}
  // One Activate: the card's entry Activate is one of them (for the District it is in now); using it leaves the card's other Activates unused.
  const E=entryActs(t),acts=def(t).acts||[];let entry=null;
  if(E.length){const all=[...E,...acts];let i=0;if(all.length>1){const a0=G.actor;G.actor=cpOf(t).idx;i=await choose(`${esc(def(t).name)}: which Activate?`,all.map((ab,k)=>({label:esc(abilityText(ab)),value:k})),{ai:{kind:'activateWhich',card:t,acts:all}});G.actor=a0}
    if(i<E.length)entry=E[i];else t.__actPick=i-E.length}
  const opt=p=>({...compel(p),...(s.copy?{copy:true}:{})});const use=p=>entry?runAbility(t,entry,p,districtOf(t),opt(p)):def(t).act({p,card:t,d:districtOf(t),...opt(p)});
  if(s.copy){const cp=cpOf(t);log(`${cn(x)}: ${cp.name} copies the Activate of ${cardLabel(t)}.`);await whileResolving([x.card,t],()=>use(cp));return}
  await enterFirst(t);const o=G.players[t.owner];if(!entry)t.activated=true;t.acts=(t.acts||0)+1;log(`${cn(x)} activates ${cardLabel(t)}${s.reuse?' (even if used)':''}.`);fireEvent('activated',{card:t,by:x.p.idx});
  if(s.reuse)await whileResolving([x.card,t],()=>use(o));else await use(o)}};
/* game: deck order, President, shop */
PRIM.manipulate={cat:'game',label:'Manipulate',params:[P_N],ai:{w:0.5,tags:['deck']},run:async(x,s)=>{await manipulate(x.p,num(x,s.n));x.did=true}};
PRIM.becomePresident={cat:'game',label:'You become President',params:[],ai:{w:1,tags:['president']},run:async(x,s)=>{G.president=x.p.idx;log(`${x.p.name} becomes President (${cn(x)}).`);fireEvent('becamePresident',{d:-1,owner:x.p.idx,by:x.p.idx});x.did=true}};
PRIM.buy={cat:'game',label:'Buy a card from the shop',params:[],ai:{w:1,tags:['shop']},run:async(x,s)=>{const p=x.p;const ok=!(G.campaign&&!campaignCanBuy(p))&&G.shop.some((id,i)=>shopCost(id,i)<=p.money);if(!ok){log(`${p.name} can't afford anything in the shop.`);x.did=false;return}const back=canBack(x);const i=chose(x,await choose('Buy which card?',G.shop.map((id,i)=>({label:`${esc(C(id).name)} ($${G.campaign?shopCost(id,i):C(id).cost})`,value:i,disabled:shopCost(id,i)>p.money})).concat(declineOpts(x,back)),{ai:{kind:'buy'}}));if(i!=null)x.did=await buyCard(p,i);else x.did=false}};
// loseGame: marks the player as having lost; the game ends when the ability that did it has finished resolving (endIfLost, end of runAbility).
PRIM.loseGame={cat:'game',label:'You lose the game (when this ability has finished resolving; the leader among the other players wins)',params:[],ai:{w:-9,tags:['lose'],suicide:true},text:()=>'you lose the game',run:async(x,s)=>{x.did=true;(G.losing=G.losing||[]).push(x.p.idx);log(`${x.p.name} loses the game (${cn(x)}).`)}};
// winGame: the player wins at once, through the same end-of-game path as a VP win from a card (endIfLost, end of runAbility).
PRIM.winGame={cat:'game',label:'You win the game (when this ability has finished resolving)',params:[],ai:{w:1,tags:['win']},text:()=>'you win the game',run:async(x,s)=>{x.did=true;if(G.over||G.vpWinner!=null)return;const k=G.districts.reduce((v,D)=>v+D.corps.filter(c=>c.owner===x.p.idx).length,0);G.vpWinner=x.p.idx;G.winWhy=`controls ${k} corporations`;log(`${x.p.name} meets ${cn(x)}'s condition to win the game.`)}};
const winsGame=a=>stepsOf(a.do).some(s=>s.a==='winGame');
// An Activate that wins the game is only open while its condition holds, so nobody (bots included) uses it up for nothing.
const actOpen=(c,a,p)=>!a.if||!winsGame(a)||cond(a.if,{p,card:c,d:districtOf(c)});
// Index of an unused Activate of c that would win the game for p right now (-1: none): a winning condition that holds, or paying for the last VP.
function winningAct(c,p){if(!inPlay(c)||!c.faceUp||c.silenced||c.owner!==p.idx)return -1;const more=extraLeft(c)>0;if(c.activated&&!ownLeftNow(c)&&!more)return -1;
  return (def(c).acts||[]).findIndex((a,i)=>(more||!(c.usedAct&&c.usedAct[i]))&&canPay(p,a.pay)&&(!a.if||cond(a.if,{p,card:c,d:districtOf(c)}))&&(winsGame(a)||(!!a.pay&&(a.do||[]).some(s=>s.a==='vp'&&p.vp+num({p,card:c,d:districtOf(c),vars:{}},s.n)>=vpWin()))))}
// Bots: take a win that is there before anything else.
async function aiWinNow(p){for(const c of allInPlay()){const i=winningAct(c,p);if(i<0)continue;c.__actPick=i;await applyTool(c,'act');await flushPending();if(G.over)return true}return false}
async function endIfLost(){
  // VP from a card wins at once when it reaches the target (Prophecy, Confederate Statue): gameWon is not awaited, so the ability finishes unwinding before the end screen is answered
  if(!G.over&&G.vpWinner!=null){const w=G.players[G.vpWinner];G.vpWinner=null;log(`${w.name} ${G.winWhy||`reaches ${vpWin()} VP`} and wins RACE!`);G.winWhy=null;gameWon(w);return}
  if(G.over||!G.losing||!G.losing.length)return;const q=G.players[G.losing[0]];G.losing=[];
  const best=[...G.players.filter(p=>p!==q)].sort((a,b)=>b.vp-a.vp||b.pop-a.pop)[0];if(!best)return;
  log(`${q.name} lost the game. ${best.name} wins.`);G.over=true;G.phase='Game over';G.winner=best.idx;if(G.onOver)G.onOver(best);if(G.campaign){campaignFinish();if(!G.sim)render();return}if(G.sim)return;
  if(typeof learnFromGame==='function')learnFromGame(best.idx);render();
  const v=await choose((typeof youv==="function"?youv:x=>x)(`${esc(q.name)} loses. ${esc(best.name)} wins RACE!`),[{label:'Back to main menu',value:1,primary:true},{label:'Look at the table',value:0}],{html:`<p>${G.players.map(p=>`${esc(p.name)}: ${p.vp} VP, ${p.pop} popularity`).join('<br>')}</p>`,ai:{kind:'human'}});if(v)toMain()}
// auction: each player (the one who does it last) wagers an amount of a resource; the highest wager wins (ties: the earliest from the player who does it); the winner pays it and runs the steps ("that card" = the target before).
PRIM.auction={cat:'game',label:'Auction: every player wagers popularity, the highest wager wins and does the steps (pays the wager)',params:[['res','auctionRes','Wager']],ai:{w:1,tags:['auction']},text:s=>`auction: each player wagers ${s.res==='money'?'$':'popularity'}, the highest wager wins and: ${(s.do||[]).map(stepText).join(', then ')||'nothing'}`,run:async(x,s)=>{
  if(!x.last){x.did=false;return} // nothing was chosen to auction
  const res=s.res||'pop',what=x.last?esc(def(x.last).name):'it';const bids=[];const a0=G.actor;
  for(const q of order((x.p.idx+1)%G.players.length)){G.actor=q.idx;const mx=Math.max(0,res==='money'?q.money:q.pop+10); // any amount they could pay (popularity can go down to -10)
    const v=await choose(`${esc(q.name)}: how much ${res==='money'?'$':'popularity'} do you wager on ${what}? (the highest wager plays it)`,Array.from({length:mx+1},(_,i)=>({label:String(i),value:i,primary:i===0})),{ai:{kind:'wager',card:x.last,res}});bids.push([q,+v||0]);log(`${q.name} wagers ${+v||0} (${cn(x)}).`)}
  G.actor=a0;bids.unshift(bids.pop());let w=bids[0];for(const b of bids)if(b[1]>w[1])w=b;
  log(`${w[0].name} wins the auction with ${w[1]}.`);if(res==='money')w[0].money-=w[1];else addPop(w[0],-w[1]);
  const y=fork(x,{p:w[0]});G.actor=w[0].idx;try{await runSteps(y,s.do||[])}finally{G.actor=a0}x.did=y.did}};
PRIM.refresh={cat:'game',label:'Refresh a card in the shop',params:[],ai:{w:0.5,tags:['shop']},run:async(x,s)=>{if(G.campaign){x.did=false;return}if(!G.shop.length)return;const back=canBack(x);const i=chose(x,await choose('Refresh which shop card?',G.shop.map((id,i)=>({label:esc(C(id).name),value:i})).concat(declineOpts(x,back)),{ai:{kind:'refresh'}}));if(i==null){x.did=false;return}const old=G.shop.splice(i,1)[0];G.shopDiscard.push(old);const n=drawShop();if(n)G.shop.splice(i,0,n);log(`${C(old).name} is replaced in the shop${n?' by '+C(n).name:''}.`);x.did=true}};

/* ---------- keywords and aliases: data (data/keywords.js) expanded into primitive steps ---------- */
const EXP=new WeakMap();
function substKw(v,s){if(typeof v==='string'&&v[0]==='$')return s[v.slice(1)];return v}
function expandKw(kw,s){const out=[];for(const st of kw.steps){if(st.when&&!s[st.when.slice(1)])continue;const o={};for(const [k,v] of Object.entries(st)){if(k==='when')continue;const r=substKw(v,s);if(r!==undefined)o[k]=r}out.push(o)}return out}
// Step -> list of primitive steps (cached per step object so pre-chosen targets and "once" bookkeeping keep their identity).
function resolveStep(s){
  let r=EXP.get(s);if(r)return r;let a=s.a,t=s;
  for(let i=0;i<4&&!PRIM[a]&&!KEYWORDS[a]&&ACTION_ALIASES[a];i++){const al=ACTION_ALIASES[a];t={...Object.fromEntries(Object.entries(t).map(([k,v])=>[(al.map||{})[k]||k,v])),...(al.set||{})};a=al.to}
  r=PRIM[a]?[{...t,a}]:KEYWORDS[a]?expandKw(KEYWORDS[a],t):[];EXP.set(s,r);return r}
const actionDef=a=>{if(PRIM[a])return PRIM[a];if(KEYWORDS[a])return KEYWORDS[a];const al=ACTION_ALIASES[a];return al?actionDef(al.to):null};
const kwCat=a=>{const d=actionDef(a);if(!d)return null;if(d.cat)return d.cat;const f=d.steps&&d.steps[0];return f&&PRIM[f.a]?PRIM[f.a].cat:null};
const NEW_STEP={winGame:{},giveControl:{tgt:'self'},gain:{res:'money',n:1,who:'me'},modify:{stat:'atk',n:1,on:'target',tgt:'self'},setStatus:{status:'silenced',tgt:{kind:'card',where:'any',owner:'any',anyZone:true}},moveZone:{tgt:{kind:'card',where:'any',owner:'any'},to:'hand'},createCard:{to:'play',who:'me'},createCorp:{n:1,where:'here'},choose:{what:'cardName'},set:{as:'x',value:1},loseGame:{},auction:{res:'pop',do:[]},forEach:{over:'districts',do:[]},inDistrict:{do:[]},activate:{which:'activate',tgt:{kind:'card',where:'any',owner:'me',notSelf:true},reuse:true},money:{n:1,who:'me'},pop:{n:1,who:'me'},draw:{n:1,who:'me'},votes:{n:1,on:'target',tgt:'self'},atk:{n:1,on:'target',tgt:'self'},play:{tgt:{kind:'card',where:'any',owner:'me',zones:['hand']},n:1,where:'choose',ctl:'owner'},manipulate:{n:1},corp:{n:1,where:'here'},playAI:{who:'me'},kill:{tgt:{kind:'unit',where:'any',owner:'any'}},purge:{tgt:'self'},purgeTop:{n:1},purgeHand:{n:1},discardHand:{n:1},toZone:{tgt:{kind:'card',where:'any',owner:'any'},zone:'hand'},move:{tgt:'self'},silence:{tgt:{kind:'card',where:'any',owner:'any',anyZone:true}},removeVote:{n:1,tgt:{kind:'card',where:'any',owner:'any'}},classifyTop:{n:1},deckToDiscard:{who:'choose'},playFromHand:{n:1},vp:{n:1},chooseOne:{options:[{label:'Option 1',do:[]},{label:'Option 2',do:[]}]},byDistrict:{A:[],B:[],C:[]},manual:{text:''},skipDiscard:{who:'me'},entrench:{tgt:'self',n:1},unentrench:{tgt:{kind:'card',where:'any',owner:'opp'}},discardTop:{n:1,who:'me'},shuffleDeck:{who:'me'},discardRandom:{n:1,who:'opponents'},stealMoney:{n:1,who:'choose'},stealPop:{n:1,who:'choose'},moveVotes:{n:1,tgt:{kind:'card',where:'here',owner:'any'}},holdVotes:{n:1},halfVote:{n:1},untap:{tgt:{kind:'card',where:'any',owner:'me'}},copyCard:{tgt:{kind:'card',where:'any',owner:'any'}},target:{tgt:{kind:'card',where:'any',owner:'any'}},reveal:{tgt:{kind:'card',where:'any',owner:'opp',zones:['hand','classified']},to:'me'},shuffleIn:{tgt:{kind:'card',where:'any',owner:'any',zones:['play','hand','discard']}},search:{tgt:{kind:'card',where:'any',owner:'me',zones:['deck','discard']},n:1,zone:'hand'},massZone:{tgt:{kind:'card',where:'any',owner:'any',notSelf:true},zone:'hand'},destroyCorp:{where:'any',owner:'any'},stealCorp:{where:'here'},control:{tgt:{kind:'unit',where:'any',owner:'opp'},until:'turn'},trigAct:{tgt:{kind:'card',where:'any',owner:'me',notSelf:true},reuse:true},trigPE:{tgt:{kind:'card',where:'any',owner:'me',notSelf:true},reuse:true}};

/* ---------- runtime helpers ---------- */
const cn=x=>def(x.card).name;
const allInPlay=()=>G.districts.flatMap(d=>d.cards).filter(c=>c.faceUp);
const hereCards=x=>x.d>=0?cardsAt(x.d).filter(c=>c.faceUp):[];
const onceOnly=(x,cs)=>{if(!x.once)return cs;const out=cs.filter(c=>!x.once.has(c));out.forEach(c=>{if(isEverywhere(c))x.once.add(c)});return out};
async function whoList(x,who,what){
  if(who==='each')return order(x.p.idx);
  if(who==='opponents')return order(x.p.idx).filter(q=>q!==x.p);
  if(who==='lastOwner')return x.last?[G.players[x.last.owner]]:[];
  if(who==='evBy')return x.ev&&x.ev.by!=null&&G.players[x.ev.by]?[G.players[x.ev.by]]:[];
  if(who==='mostVP'||who==='leastVP')return order(x.p.idx).filter(q=>whoRankOK(who,q));
  if(who==='nonCtl')return order(x.p.idx).filter(q=>q.idx!==controller(x.d));
  if(who==='choose1v1'&&G.players.length===2)return [x.p];
  if(who==='choose'||who==='choose1v1'){const pe=preTake('p');if(pe){if(pe.v==null)return [];if(G.players[pe.v])return [G.players[pe.v]]}const back=canBack(x);const q=chose(x,await choosePlayer(`${cn(x)}: which player ${what}?`,undefined,{kind:'player',harm:+aiOf(x.prim,'harm',0)||0},declineOpts(x,back)));if(q)await onPlayerTargeted(x,q);return q?[q]:[]}
  return [x.p];
}
function lastCtl(x){return x.lastOwner&&x.lastOwner.c===x.last?x.lastOwner.o:x.last.owner}
function tgtFilter(x,t,extra,mass){
  return c=>{
    if(inPlay(c)&&!c.faceUp)return false;
    if(t.kind==='unit'&&!isUnit(c))return false;
    if(inPlay(c)&&t.where==='here'&&!unitIn(c,x.d))return false;
    if(inPlay(c)&&t.where==='other'&&districtOf(c)===x.d)return false;
    if(t.owner==='me'&&c.owner!==x.p.idx)return false;
    if(t.owner==='opp'&&c.owner===x.p.idx)return false;
    if(t.owner==='president'&&c.owner!==G.president)return false;
    if(t.owner==='lastOwner'&&(!x.last||c.owner!==lastCtl(x)))return false;
    if(t.owner==='evBy'&&(!x.ev||c.owner!==x.ev.by))return false;
    if(t.notLast&&c===x.last)return false;
    if(t.distinct&&x.chosenD&&x.chosenD.includes(c))return false;
    if(t.faction&&!factionsOf(c).includes(resF(t.faction,x.card,x)))return false;
    if(t.notFaction&&factionsOf(c).includes(resF(t.notFaction,x.card,x)))return false;
    if(t.nonUnit&&isUnit(c))return false;
    if(t.hasVotes&&!(inPlay(c)&&votesOn(c)>0))return false;
    if(!mass&&c!==x.card&&hasCant(c,'targetAny'))return false;
    if(!mass&&G.noTgtUnits&&inPlay(c)&&isUnit(c)&&c!==x.card)return false;
    if(!mass&&!targetCostOK(x,c))return false;
    if(!mass&&c.owner!==x.p.idx&&hasCant(c,'targetOpp'))return false;
    if(t.costMax!=null&&!(def(c).cost!=null&&def(c).cost<=t.costMax))return false;
    if(t.costMin!=null&&!(def(c).cost!=null&&def(c).cost>=t.costMin))return false;
    if(t.notSelf&&c===x.card)return false;
    if(t.strongest){const us=hereCards(x).filter(isUnit);if(!isUnit(c)||atkOf(c)!==Math.max(...us.map(atkOf)))return false}
    if(t.weaker&&!(atkOf(c)<atkOf(x.card)))return false;
    if(extra&&!extra(c))return false;
    return true;
  };
}
const TZONES={play:'In play',hand:'Hand',top:'Top of deck',deck:'Anywhere in deck',classified:'Classified',discard:'Discard',purge:'Purge pile',shop:'Shop'};
function zonesOf(t){if(!t||typeof t!=='object')return ['play'];if(t.zones&&t.zones.length)return t.zones;const z=[];if(t.inPlay!==false)z.push('play');if(t.anyZone)z.push('classified','hand','deck','discard','purge');if(t.discard)z.push('discard');return z.length?z:['play']}
// A step whose first primitive chooses a card can have its target chosen before the response window (Classified responses).
// R15 (narrowed): in a 1v1 game only the Attack/votes from POPULARITY (+3/-3 bonus) and from CORPORATIONS must go on your own cards (placeAtk/placeVotes and the popularity prompts in core.js). Card abilities work as printed and may target opponents.
const condKnown=k=>!k||!/did|last|prev|val|var:|chosen|this\.(?!votes|atk)/.test(JSON.stringify(k));
function preTargetable(s){if((s.if&&!condKnown(s.if))||s.noPre||s.each)return false;const rs=resolveStep(s)[0];if(!rs||rs.noPre||rs.each||rs.eachOwner)return false;const P=PRIM[rs.a];const t=rs.tgt;
  return !!(P&&P.pre&&P.pre(rs)&&t&&typeof t==='object'&&t.owner!=='lastOwner'&&!t.notLast&&zonesOf(t).every(z=>z==='play'||z==='discard'||z==='purge'))}
// ---- Targets chosen BEFORE the Classified response window. Cards in play are pre-chosen into x.pre (see pickT); the other choices (a District, a player, a corporation, the mode of "choose one")
// go into x.preQ (step -> ordered list of {k,v}) and are taken back by the matching choice site while that step resolves (window.CURPRE = that step's list, set in runPrims):
// k 'd' = District index (chooseDistrict), 'p' = player index (whoList 'choose'), 'corp' = {D,k} or null (pickCorp), 'm' = option index (chooseOne). A choice that is no longer valid when it resolves fizzles
// (a corporation that is gone does nothing) or, for a District that is no longer allowed, is asked again. Arrow keys on the stack entry: card uid, 'p<seat>', 'c<district>,<slot>' (corporation), 'd<district>'.
function chooseD(t,f,ai){const pe=preTake('d',f);if(pe&&G.districts[pe.v])return Promise.resolve(pe.v);return chooseDistrict(t,f,ai)}
function preTake(k,ok){const q=window.CURPRE;if(!q||!q.length||q[0].k!==k)return null;const e=q.shift();if(ok&&e.v!=null&&k!=='corp'&&!ok(e.v))return null;return e}
function prePush(x,s,k,v,tg){const m=x.preQ||(x.preQ=new Map());if(!m.has(s))m.set(s,[]);m.get(s).push({k,v});if(tg!=null&&x.stk&&!x.stk.tg.includes(tg)){x.stk.tg.push(tg);render()}}
const corpKey=o=>'c'+o.di+','+o.D.corps.indexOf(o.k);
const corpDestOK=o=>i=>i!==o.di&&G.districts[i].corps.length<corpCap(i);
// Choose, ahead of time, the non-card choices of one step. Returns false if the ability was cancelled.
async function preOther(x,s,rs){
  if(!rs||s.if||s.may||rs.if||rs.may)return true;const a=rs.a;
  if(a==='chooseOne'){const o=rs.options||[];if(!o.length)return true;let can=G.campaign?campaignOptions(x.p,o):o.map((_,i)=>i);if(!can.length)return true;
    const n=Math.min(rs.n||1,can.length);
    for(let k=0;k<n;k++){const i=await askMode(x,o,can,n,k);if(G.over)return false;if(i==null||!o[i])break;can=can.filter(j=>j!==i);prePush(x,s,'m',i);if(!(await preSteps(x,o[i].do||[])))return false}
    return true}
  if((a==='target'||a==='trigAct')&&typedCorps(x,rs.tgt).length){const v=await pickCardOrCorp(x,rs.tgt,'is targeted',null,a==='target');if(G.over)return false;
    if(v&&v.D)prePush(x,s,'tc',{D:v.D,k:v.k},corpKey(v));else{x.pre.set(s,v?{c:v,z:zoneKey(v),d:districtOf(v)}:null);if(v){x.stk.tg.push(arrowKey(v));render()}}
    return true}
  if(a==='destroyCorp'||a==='stealCorp'||a==='moveCorp'){
    const o=await pickCorp(x,a==='stealCorp'?{where:rs.where,owner:'opp'}:rs,a==='destroyCorp'?'destroy':a==='stealCorp'?'steal':'move');if(G.over)return false;
    prePush(x,s,'corp',o?{D:o.D,k:o.k}:null,o?corpKey(o):null);
    if(o&&a==='moveCorp'){const okD=corpDestOK(o);if(G.districts.some((_,i)=>okD(i))){const d=await chooseDistrict(`${cn(x)}: move ${esc(corpLbl(o))} to which District?`,okD,{kind:'district',harm:0,auto:true});if(d!=null)prePush(x,s,'d',d,'d'+d)}}
    return !G.over}
  if(a==='moveUnitOrCorp'){const it=await ucPick(x);if(G.over)return false;
    if(!it){prePush(x,s,'uc',null);return true}
    prePush(x,s,'uc',it.D?{D:it.D,k:it.k}:it,it.D?corpKey({...it,di:G.districts.indexOf(it.D)}):null);
    if(it.D){const o={...it,di:G.districts.indexOf(it.D)};const okD=corpDestOK(o);if(G.districts.some((_,i)=>okD(i))){const d=await chooseDistrict(`${cn(x)}: move ${esc(corpLbl(o))} to which District?`,okD,{kind:'district',harm:0,auto:true});if(d!=null)prePush(x,s,'d',d,'d'+d)}}
    else{const from=districtOf(it);const d=await chooseDistrict(`${cn(x)}: move ${esc(def(it).name)} to which District?`,i=>i!==from);if(d!=null)prePush(x,s,'d',d,'d'+d)}
    return !G.over}
  const giveMe=a==='gain'&&rs.give&&rs.who==='me'&&(rs.res==='money'||rs.res==='pop');
  const askP=(rs.who==='choose'||(rs.who==='choose1v1'&&G.players.length>2))&&((a==='gain'&&rs.res!=='votes'&&rs.res!=='vp')||a==='createCard'||(a==='moveZone'&&rs.from&&PILE[rs.from+'>'+rs.to])||(a==='setStatus'&&(rs.status==='skipDiscard'||rs.status==='corpChoice')));
  if(askP||giveMe){const L=await whoList(x,giveMe?'choose':rs.who,'is targeted');if(G.over)return false;if(L[0])prePush(x,s,'p',L[0].idx,'p'+L[0].idx);return true}
  if(a==='createCorp'&&rs.where==='choose'){const d=await chooseDistrict(`${cn(x)}: create a corporation in which District?`,corpRoom,{kind:'district',harm:0,auto:true});if(d!=null)prePush(x,s,'d',d,'d'+d);return !G.over}
  if(a==='modify'&&rs.stat==='atk'&&rs.on==='district'){const n=num(x,rs.n);const d=await chooseDistrict(`${cn(x)}: all units in which District get ${n>0?'+':''}${n} Attack?`,undefined,{kind:'district',harm:n<0?1:0});if(d!=null)prePush(x,s,'d',d,'d'+d);return !G.over}
  if(a==='createCard'&&rs.to==='play'&&rs.copy!=='last'&&!(rs.where==='here'&&x.d>=0)&&(!rs.who||rs.who==='me')){const tk=CARDS[rs.id||TOKEN_ID];if(tk){const q=x.p,nm=tk.name,art=an(nm);const d=await chooseDistrict(`${esc(q.name)} plays ${art} ${nm}: which District?`,i=>canPlayHere(q,i));if(d!=null)prePush(x,s,'d',d,'d'+d);return !G.over}}
  return true}
// Pre-choose every target of a list of steps (the ability's steps, or the steps of the chosen "choose one" option). Returns false if the ability was cancelled.
async function preSteps(x,steps){
  for(const s of steps||[]){const rs=resolveStep(s)[0];x.prim=rs;
    if(s.if||s.may){ // optional / conditional step: decide "use it or skip" and pick its targets now, when nothing hidden depends on how the earlier steps turn out
      if(!rs||rs.if||s.noPre||(s.if&&!cond(s.if,x))||!preTargetable(s))continue;
      if(s.may){const pc=stepPayCost(x,s);if(pc&&!canPay(x.p,pc))continue;
        const yes=await (x.polD!=null?polYesno(x,s):yesno(`${cn(x)}: ${esc(stepText(s))}?`));if(G.over)return false;(x.preMay=x.preMay||new Map()).set(s,!!yes);if(!yes)continue}}
    if(rs&&rs.a==='moveZone'&&rs.eachOwner&&!s.if&&!s.may){const L=[];const sa=G.actor,pm=x.must;commit(x);x.opt=false;x.must=true;for(const q of order(x.p.idx)){const t=await pickT(x,rs.tgt,eachWhat(rs,q),c=>c.owner===q.idx);if(t){L.push({c:t,z:zoneKey(t),d:districtOf(t)});x.stk.tg.push(t.uid);render()}if(G.over)return false}G.actor=sa;x.must=pm;x.preEach.set(rs,L)}
    else if(preTargetable(s)&&!typedCorps(x,rs.tgt).length){x.opt=stepOpt(s,rs);x.must=mustStep(x,s,rs);const t=await pickT(x,rs.tgt,'is targeted',rs.a==='setStatus'&&rs.status==='silenced'&&x.p.ai?silenceable:(rs.a==='modify'&&rs.stat==='votes'&&rs.remove?c=>votesOn(c)>0:null));if(t||!x.late||allInPlay().some(tgtFilter(x,rs.tgt)))x.pre.set(s,t?{c:t,z:zoneKey(t),d:districtOf(t)}:null); // (late: nothing to choose yet, so ask when it resolves)
      x.opt=false;x.must=false;if(t){x.stk.tg.push(arrowKey(t));render()}if(G.over)return false;
      if(t&&rs.a==='moveZone'&&rs.to==='district'&&!rs.multi){const from=districtOf(t);const d=await chooseDistrict(`${cn(x)}: move ${esc(def(t).name)} to which District?`,i=>i!==from);if(d!=null)prePush(x,s,'d',d,'d'+d);if(G.over)return false}}
    else{x.opt=stepOpt(s,rs);x.must=mustStep(x,s,rs);const go=await preOther(x,s,rs);x.opt=false;x.must=false;if(!go)return false}}
  return true}
let _respBusy=0;
// Who could answer right now: q's Classified cards that may be revealed (not already revealed this turn, somewhere to play them, Auto-pass off).
function respCards(q){const cs=q.classified.filter(c=>c.revR!==G.round);if(!cs.length||!G.districts.some((_,i)=>canPlayHere(q,i)))return [];return typeof clsAutoPass==='function'&&clsAutoPass(q)?[]:cs}
const canAnyoneRespond=()=>!!G&&!G.over&&_respBusy<4&&G.players.some(q=>respCards(q).length);
// Why an ability's own condition (ab.if / ab.need) does not hold now, or null when it does.
function unmetWhy(x,ab){
  if(ab.if&&!cond(ab.if,x))return `${cn(x)}: condition not met (${condLabel(ab.if)}).`;
  if(ab.need){const hid=noChoose(),k=allInPlay().filter(tgtFilter(x,ab.need.tgt,c2=>!hid(c2))).length;if(k<ab.need.n)return `${cn(x)}: needs ${ab.need.n} other units it can target, so nothing happens.`}
  return null}
async function responseWindow(src){
  if(!G||G.over||_respBusy>=4)return;
  let played=false;
  const seat0=G.seat,view0=G.viewer,act0=G.actor;_respBusy++;
  try{
    let again=true;
    while(again&&!G.over){again=false;
      for(const q of order(act0!=null?act0:G.president)){
        const cs=respCards(q);if(!cs.length)continue; // (also skips a human who toggled Auto-pass Classified, hotkey P)
        G.actor=q.idx;
        if(typeof respUI==='function'&&respUI(q)){const r=await respPrompt(q,src,cs);if(r&&r.c&&q.classified.includes(r.c)){await playClassified(q,r.c,r.d);played=again=true;break}continue}   // Classified controls B: arm on the table, no modal
        if(!q.ai&&homeSeat()==null&&G.viewer!==q.idx){const yes=await choose(`${esc(q.name)}: respond to ${esc(src)} with a Classified card?`,[{label:'Yes, show my Classified cards',value:1},{label:'Pass',value:0,primary:true}],{pos:'anchored'});if(!yes)continue}
        const v=await choose(`${esc(q.name)}: respond to ${esc(src)} with a Classified card?`,[...cs.map(c=>({label:'Reveal and play '+esc(def(c).name),value:c})),{label:'Pass',value:null,primary:true}],{pos:'anchored',ai:{kind:'clsReveal'}});
        if(v&&q.classified.includes(v)){await playClassified(q,v);played=again=true;break}
      }
    }
  }finally{_respBusy--;G.actor=act0}
  if(G.over)return;
  if(G.seat!==seat0&&seat0!=null){const p0=G.players[seat0];if(view0===seat0)await handoff(p0,'Back to your turn.');else{G.seat=seat0;G.viewer=view0;render()}}
  return played;
}
// One-word prompt for card-sourced target choices (compact banner): derived from the primitive being run.
const KW_WORD={silenced:'Silence',entrenched:'Entrench',discard:'Discard',purge:'Purge',hand:'Return',deck:'Deck',top:'Deck',classified:'Classify',district:'Move',atk:'Attack',votes:'Vote',entX:'Entrench'};
function kwOf(pr){
  if(!pr)return 'Target';
  const cap=w=>{w=String(w||'target');return w.charAt(0).toUpperCase()+w.slice(1)};
  switch(pr.a){
    case 'moveZone':{const to=pr.to||'hand';if(to==='discard'&&pr.tgt&&typeof pr.tgt==='object'&&pr.tgt.kind==='unit')return 'Kill';return KW_WORD[to]||cap(to)}
    case 'setStatus':return KW_WORD[pr.status]||cap(pr.status);
    case 'modify':{if(pr.stat==='atk'){const n=typeof pr.n==='number'?pr.n:null;return n==null?'Attack':(n<0?'':'+')+n+' Attack'}if(pr.stat==='votes')return pr.remove?'Remove vote':'Vote';return KW_WORD[pr.stat]||cap(pr.stat)}
    case 'play':return 'Play';case 'swap':return 'Swap';case 'control':return 'Control';case 'target':return 'Target';
    default:return cap(pr.a)}
}
// None and Cancel on target choices (owner's rule). Every target choice of your own abilities offers None (value null): that step does nothing (x.did false, x.last cleared),
// the ability still counts as used and its printed costs are paid. No None when the choice is required (x.must, see mustStep): each-player effects, force, policy effects, buy and
// entrench costs, a replacement effect, or someone else making you choose. A data step may set req:true too. x.opt = the running step is printed "may" / optional (None even so).
// Cancel (value BACK) is separate: a voluntarily started Activate carries x.undo until something is committed (a choice made, None included, an effect done, a Classified card
// played). Its first target choice offers Cancel, which takes the WHOLE activation back. canBack(x): offer it now. chose(x,v): call after a prompt.
const BACK_OUT={backOut:true};
const stepOpt=(s,rs)=>!!((s&&(s.may||s.optional))||(rs&&(rs.may||rs.optional)));
const reqStep=s=>!!(s&&(s.req||s.force||s.each||s.eachOwner));
const mustStep=(x,s,rs)=>!!(x.req||x.volCost||x.polD!=null||(x.card&&x.card.kind==='policy')||reqStep(s)||reqStep(rs));
// May the chooser pick None? (ai.noNone: a bot that is kept to the old "take it if you can" play.)
function noneOK(x){if(x.opt)return true;if(x.must||(G.actor!=null&&G.actor!==x.p.idx))return false;const a=x.p.ai;return !(a&&a.noNone)}
const canBack=x=>!!(x.undo&&!x.undo.done&&!x.opt);
function commit(x){if(x.undo)x.undo.done=true}
function chose(x,v){if(v===BACK)throw BACK_OUT;commit(x);return v}
const declineOpts=(x,back,none='None')=>[...(noneOK(x)?[{label:none,value:null}]:[]),...(back?[{label:'Cancel',value:BACK}]:[])];
// Snapshot taken before an Activate starts: restore() gives back the use of the card, costs paid and the queued "activated" triggers.
function undoPoint(p,c,more){
  const n=G.pending.length,xu=G.xUsed&&{...G.xUsed},pick=(o,ks)=>Object.fromEntries(ks.map(k=>[k,o[k]]));
  const P=pick(p,['money','pop','net','popStart','upop','popDirty','hit10']),C=c&&pick(c,['activated','acts','exclUsed','grantUsed','grantRound','zaRound']),ua=c&&c.usedAct&&{...c.usedAct};
  const once=[...polSrcs(),...G.districts.flatMap(d=>d.cards)].map(k=>[k,k.onceR&&{...k.onceR}]);
  return {done:false,taken:false,restore(){this.taken=true;G.pending.length=n;G.xUsed=xu;Object.assign(p,P);if(c)Object.assign(c,C,{usedAct:ua});for(const [k,o] of once)k.onceR=o;if(more)more()}}
}
async function pickT(x,t,what,extra,opts={}){
  if(x.pre&&x.curStep&&x.pre.has(x.curStep)&&t!=='self'&&t!=='last'){const r=x.pre.get(x.curStep);x.pre.delete(x.curStep);if(!r)return null;
    if(!findCard(r.c.uid)||zoneKey(r.c)!==r.z||districtOf(r.c)!==r.d){log(`${cn(x)}: ${def(r.c).name} moved before the ability resolved, so that effect is canceled.`);return null}return r.c}
  if(t==='self')return x.card;
  if(t==='last')return x.last&&findCard(x.last.uid)?x.last:null;
  if(t==='source')return x.src&&findCard(x.src.uid)?x.src:null;
  t=t||{kind:'card'};
  let f=tgtFilter(x,t,x.once?c=>!x.once.has(c)&&(!extra||extra(c)):extra,!!(opts.search&&t.quiet));
  const zs=zonesOf(t),hid=noChoose();let r;
  // "All targets must target this card if possible": only if it can legally be targeted by this effect right now (in play among the effect's zones, targetable, cost affordable).
  if(!opts.search&&zs.includes('play')){const f0=f;const must=replacers('chooseTarget',{by:x.p.idx}).filter(([c,a])=>a.restrict==='self'&&f0(c)&&!hid(c)).map(([c])=>c);if(must.length){f=c=>must.includes(c);log(`${must.map(c=>def(c).name).join(', ')}: all targets must target it if possible.`)}}
  const opt=!!(t.optional||x.opt),none=opt||noneOK(x),back=!opt&&canBack(x); // opt = printed optional (label as before)
  if(t.auto&&zs.every(z=>z==='play')&&allInPlay().filter(f).length===1){r=allInPlay().filter(f)[0];commit(x)}
  else if(zs.every(z=>z==='play'||z==='classified')){const ff=zs.includes('play')?f:(c=>!inPlay(c)&&f(c));const any=[...G.districts.flatMap(d=>d.cards),...(zs.includes('classified')?G.players.flatMap(p=>p.classified):[])].some(c=>!hid(c)&&ff(c));
    r=await chooseCard(`${cn(x)}: choose a target that ${what}.`,ff,{classified:zs.includes('classified'),optional:none,cancel:back,noneLabel:opt?null:'None',ai:aiDesc(x,what),...(x.polD!=null?{bare:true,district:x.polD,kw:kwOf(x.prim)}:x.card&&x.card.uid!=null?{bare:true,src:x.card.uid,kw:kwOf(x.prim)}:{})});if(any)r=chose(x,r);if(r&&!zs.includes('play')&&inPlay(r))r=null}
  else{
    const pool=[];
    if(zs.includes('play'))allInPlay().filter(c=>f(c)&&!hid(c)).forEach(c=>pool.push([c,`in play, ${G.districts[districtOf(c)].name}, ${c.owner===x.p.idx?'yours':esc(G.players[c.owner].name)+"'s"}`]));
    for(const q of order(x.p.idx)){const nm=q===x.p?'your':esc(q.name)+"'s";
      if(zs.includes('hand'))q.hand.filter(f).forEach(c=>pool.push([c,`${nm} hand`]));
      if(zs.includes('top')&&!zs.includes('deck')&&topCard(q)){const c=q.deck[q.deck.length-1];if(f(c))pool.push([c,`top of ${nm} deck`])}
      if(zs.includes('deck'))q.deck.filter(f).forEach(c=>pool.push([c,`${nm} deck`]));
      if(zs.includes('classified'))q.classified.filter(f).forEach(c=>pool.push([c,`${nm} Classified`]));
      if(zs.includes('discard'))q.discard.filter(f).forEach(c=>pool.push([c,`${nm} discard`]));
      if(zs.includes('purge'))q.purged.filter(f).forEach(c=>pool.push([c,`${nm} purge pile`]));
    }
    if(zs.includes('shop'))G.shop.forEach((id,i)=>{const c=mk(id,x.p.idx);c.shopIdx=i;if(f(c))pool.push([c,'shop'])});
    if(!pool.length){log('No valid target.');return null}
    const humanPol=!!opts.force&&x.polD!=null&&!x.p.ai&&!(G.players[G.actor]&&G.players[G.actor].ai);   // a policy's choice is clicked by the human even when only one card qualifies
    if((pool.length===1&&zs.length===1&&zs[0]==='top')||(!none&&opts.force&&!humanPol&&pool.length===1)){r=pool[0][0];commit(x)}else r=chose(x,await choose(`${cn(x)}: which card ${what}?`,pool.map(([c,w])=>({label:`${esc(def(c).name)} <span class="muted">(${w})</span>`,value:c})).concat(none?[{label:'None',value:null}]:[],back?[{label:'Cancel',value:BACK}]:[]),{ai:aiDesc(x,what),...(zs.includes('shop')?{}:{pick:{cards:pool.map(e=>e[0]),undo:back,...(x.polD!=null?{pol:x.polD,kw:kwOf(x.prim)}:x.card&&x.card.kind!=='policy'&&x.card.uid!=null?{src:x.card.uid}:{})}})}));
    if(r&&r.shopIdx!=null){if(G.campaign){campaignTake(r.shopIdx);campaignTag(r,x.p)}else G.shop.splice(G.shop.indexOf(r.id),1);delete r.shopIdx;r.fromShop=true;(G.limbo=G.limbo||[]).push(r);log(`${def(r).name} is taken from the shop.`)}
  }
  if(r&&t.distinct)(x.chosenD=x.chosenD||[]).push(r);
  if(r&&x.once&&inPlay(r)&&isEverywhere(r))x.once.add(r);
  if(r){if(opts.noArrow){}else if(opts.search)showTarget(x,r.uid);else{
    // R6: if the targeted card was moved by a "when targeted" effect (Fentanyl purges it), the target is gone: the effect does nothing to it (a purged card stays purged).
    const z0=zoneKey(r),d0=districtOf(r),g0=r.zgen||0;await onTargeted(x,r);
    if(zoneKey(r)!==z0||districtOf(r)!==d0||(r.zgen||0)!==g0){log(`${def(r).name} left before the effect could happen, so the effect on it is canceled.`);return null}}}return r;
}
// Everything that happens when a card is chosen as a target: arrow, targeting costs, "when targeted" triggers.
async function onTargeted(x,r){
  showTarget(x,r.uid);await aiTargetPause();
  for(const [c,a] of replacers('targeted',{card:r,by:x.p.idx}))if(a.cost&&a.cost.pop){addPop(x.p,-a.cost.pop);log(`${x.p.name} pays ${a.cost.pop} popularity to target ${def(r).name}.`)}
  const n0=G.pending.length;fireEvent('targeted',{card:r,by:x.p.idx,src:x.card});
  if(!r.silenced)for(const ab of (def(r).rule.abilities||[]).filter(a=>a.on==='targeted')){
    if(ab.by==='opp'&&x.p.idx===r.owner)continue;if(ab.once&&onceUsed(r,ab))continue;
    G.pending.push({c:r,fn:c=>{if(c.silenced)return;log(`${def(c).name} triggers (it was targeted).`);return runAbility(c,ab,G.players[c.owner],null,{last:x.card&&findCard(x.card.uid)?x.card:null,src:x.card||null})}});
  }
  if(G.pending.length>n0){const a0=G.actor;await flushPending();G.actor=a0}
}
// A player chosen as a target (e.g. "Target player draws a card").
async function onPlayerTargeted(x,q){
  showTarget(x,'p'+q.idx);await aiTargetPause();
  const n0=G.pending.length;fireEvent('playerTargeted',{d:-1,owner:q.idx,by:x.p.idx,src:x.card});
  if(G.pending.length>n0){const a0=G.actor;await flushPending();G.actor=a0}
}
// Once-per-turn limit for triggered abilities.
function onceUsed(c,ab){const k=(def(c).rule.abilities||[]).indexOf(ab);c.onceR=c.onceR||{};if(c.onceR[k]===G.round)return true;c.onceR[k]=G.round;return false}
const onceSpent=(c,ab)=>!!(c.onceR&&c.onceR[(def(c).rule.abilities||[]).indexOf(ab)]===G.round);
const canBePurged=c=>{const z=zoneKey(c);return !!z&&z!=='purge'&&!(z==='play'&&hasCant(c,'leavePlay'))};
// Bots' answer to an optional "purge it" that is only used up by saying yes: anyone else's card, or one of their own starters.
const botPurges=(p,c)=>!!c&&(c.owner!==p.idx||(typeof STARTER_IDS!=='undefined'&&(STARTER_IDS.includes(c.id)||!!def(c).campaign)));
/* ---------- replacement effects: {on:'replace', event, match, may, cost:{pop}, do, cancel, redirect, restrict} ----------
   A card in play changes something that would happen. Events (fixed points in the engine): killOrPurge (a unit in play would be killed or purged),
   zoneMove (a card would change zones because of a card effect), chooseTarget (candidates for a target), targeted (a card is chosen as a target).
   event 'moved' is not instead of anything: after a card arrives, its controller may pay cost and move it on (Deep State; see offerMoves).
   match: {by:'me'|'opp' (who causes it, seen from this card's controller), of:'notBy' (the affected card is not the causer's) , self:true (it is about this card), kind:'unit'}.
   do: steps this card's controller runs first ("that card" = what they pick); redirect:{card:'last',to:'discard'} carries on with that card / zone, cancel:true stops the event;
   restrict:'self' (chooseTarget): all targets must target this card if possible; cost:{pop:n} (targeted): the targeting player pays. Depth limit 1: while one runs, no other applies. */
const REPLACE_EVENTS={killOrPurge:'a unit in play would be killed or purged',zoneMove:'a card would change zones because of a card effect',moved:'a card has changed zones because of a card effect',chooseTarget:'a target is chosen',targeted:'a card is targeted'};
function matchEv(c,m,ev){
  if(!ev)return true;const by=ev.by,t=ev.card;
  if(m.by==='opp'&&by===c.owner)return false;if(m.by==='me'&&by!==c.owner)return false;
  if(m.of==='notBy'&&t&&t.owner===by)return false;if(m.self&&t!==c)return false;
  if(m.kind==='unit'&&!(t&&inPlay(t)&&isUnit(t)))return false;return true}
function replacers(event,ev){
  if(!G||!G.districts||G.repBusy)return [];const out=[];
  for(const c of allInPlay()){if(c.silenced)continue;for(const a of def(c).rule.abilities||[]){if(a.on!=='replace'||a.event!==event||!matchEv(c,a.match||{},ev))continue;if(a.if&&!cond(a.if,{p:G.players[c.owner],card:c,d:districtOf(c)}))continue;out.push([c,a])}}
  return out}
// Targeting costs: can this player afford to target c?
function targetCostOK(x,c){return replacers('targeted',{card:c,by:x.p.idx}).every(([k,a])=>!(a.cost&&a.cost.pop)||x.p.pop-a.cost.pop>=-10)}
const RZONES={play:'In play',hand:'Hand',top:'Top of deck',discard:'Discard',purge:'Purge pile',classified:'Classified'};
// Apply the first matching replacement to an event: returns the (changed) event, or false if it is cancelled.
async function replaceEvent(event,ev){
  for(const [c,a] of replacers(event,ev)){
    const p=G.players[c.owner];if(a.may&&p.ai)continue;                       // the AI does not use optional replacements
    if(a.cost&&a.cost.pop&&p.pop-a.cost.pop<-10)continue;
    const a0=G.actor;G.actor=p.idx;
    if(a.may&&!(await yesno(`${esc(def(c).name)}: ${a.cost&&a.cost.pop?`pay ${a.cost.pop} popularity to `:''}change where ${esc(def(ev.card).name)} goes instead?`))){G.actor=a0;continue}
    if(a.cost&&a.cost.pop){addPop(p,-a.cost.pop);log(`${p.name} pays ${a.cost.pop} popularity (${def(c).name}).`)}
    log(`${def(c).name}: replacement effect (${REPLACE_EVENTS[event]}).`);
    const y={p,card:c,d:districtOf(c),did:true,vars:{},ev,req:true};G.repBusy=true;
    try{await runSteps(y,a.do||[])}finally{G.repBusy=false;G.actor=a0}
    if(a.cancel)return false;
    const rd=a.redirect;if(rd){
      if(rd.card==='last'){if(!y.last||!findCard(y.last.uid)){log(`Nothing to replace it with, so it doesn't happen.`);return false}ev.card=y.last}
      if(rd.to==='choose'){const a1=G.actor;G.actor=p.idx;const z=await choose(`${esc(def(c).name)}: move ${esc(def(ev.card).name)} to which zone?`,Object.entries(RZONES).map(([k,l])=>({label:l,value:k})));G.actor=a1;ev.zone=z}
      else if(rd.to)ev.zone=rd.to}
    return ev}
  return ev}
/* ---------- after-arrival moves (event 'moved', Deep State) ----------
   While an ability resolves, G.__fx = {p: its controller, m: []} collects the zone changes it causes (zoneMoved calls fxNote). When the ability has
   finished, and before the triggers it queued resolve, each moved card is offered to that player's 'moved' cards. A card that has moved again is skipped.
   Not collected: policy abilities, buying, costs paid to buy, Clean up, laying / playing Classified cards, District moves. Bots never use it, so nothing is collected for them. */
const zoneOfDeck=z=>z==='top'?'deck':z;
function fxFor(x){const c=x.card;if(!c||c.kind==='policy'||x.polD!=null||x.p.ai||(typeof _ismInSearch!=='undefined'&&_ismInSearch))return null;
  const a=x.ab;if(a&&a.on==='bought'&&(a.do||[]).length===1&&a.do[0].a==='toZone'&&a.do[0].tgt==='self'&&a.do[0].zone==='discard')return null; // the Buy box "Put in Discard" is part of buying
  return {p:x.p.idx,m:[]}}
function fxNote(c,from,to){
  if(from==null||from===to)return; // (a District move is 'play' to 'play')
  c.__zc=(c.__zc||0)+1;const f=G&&G.__fx;if(!f)return;
  const w=replacers('moved',{card:c,by:f.p}).filter(([k])=>k.owner===f.p);if(!w.length)return;
  const i=f.m.findIndex(m=>m.c===c);if(i>=0)f.m.splice(i,1); // only where it ended up
  f.m.push({c,from,to,zc:c.__zc,w})}
const stillThere=m=>(m.c.__zc||0)===m.zc&&zoneOfDeck(zoneKey(m.c))===zoneOfDeck(m.to);
// The zones a moved card can be sent to now. "Top of deck" after a shuffle is always offered, so the list never tells where the shuffle put it.
function moveZonesFor(m){
  const c=m.c,now=zoneKey(c),o=G.players[c.owner];if(inPlay(c)&&hasCant(c,'leavePlay'))return [];
  return Object.keys(RZONES).filter(z=>z==='play'?now!=='play'&&G.districts.some((_,i)=>canPlayHere(o,i))
    :z==='top'?!(m.to==='top'&&now==='top')
    :z==='classified'?now!=='classified'&&!hasCant(c,'classify')&&!clsFull(o,c):now!==z)}
// Who may be told which card this is: everyone (it is or was in a public zone, or is revealed), or just the player p (their own hand / Classified, something they can see).
function movedName(m,p){
  const c=m.c,pub=['play','discard','purge','shop'],now=zoneKey(c);
  const all=pub.includes(now)||pub.includes(m.from)||!!(c.rev&&c.rev.all);
  if(all)return def(c).name;
  const mine=(c.owner===p.idx&&[now,m.from].some(z=>z==='hand'||z==='classified'))||!!(c.rev&&(c.rev.to||[]).includes(p.idx))||(seesHidden(p.idx)&&(now==='top'||now==='classified'));
  // hot-seat: don't show a hidden card while the screen belongs to someone else (online, the prompt only goes to p)
  const screenOk=(typeof NET!=='undefined'&&NET.role)||G.viewer===p.idx||G.players.filter(q=>!q.ai).length<2;
  return p&&mine&&screenOk?def(c).name:null}
async function offerMoves(pi,moves){
  const p=G.players[pi];const no=new Set(); // "No to all"
  for(let i=0;i<moves.length;i++){let m=moves[i];const used=new Set(); // each card offers at most once per moved card
    for(;;){
      if(G.over)return;if(!stillThere(m))break;
      const e=m.w.find(([w])=>!used.has(w.uid)&&!no.has(w.uid)&&inPlay(w)&&!w.silenced&&w.owner===pi);if(!e)break;
      const [w,a]=e;used.add(w.uid);const cost=(a.cost&&a.cost.pop)||0;if(cost&&!canPay(p,{pop:cost}))continue;
      const zs=moveZonesFor(m);if(!zs.length)continue;
      const nm=movedName(m,p),now=zoneKey(m.c),mine=m.c.owner===pi,who=esc(G.players[m.c.owner].name);
      const label=nm?`${mine?'your':who+"'s"} ${esc(def(m.c).name)}`:`a card of ${mine?'yours':who+"'s"}`;
      const opts=[...zs.map(z=>({label:RZONES[z],value:z})),{label:'No',value:null,primary:true}];
      if(moves.slice(i+1).some(stillThere))opts.push({label:'No to all',value:'all'});
      const a0=G.actor;G.actor=pi;
      const z=await choose(`${esc(def(w).name)}: ${label} went to ${now==='deck'?'Deck':RZONES[now]}. ${cost?`Pay ${cost} popularity to move`:'Move'} it to…`,opts,nm?{html:bigImg(m.c.id)}:{});
      G.actor=a0;
      if(z==='all'){no.add(w.uid);continue}
      if(!z||!zs.includes(z)||!stillThere(m))continue;
      if(cost){addPop(p,-cost);log(`${p.name} pays ${cost} popularity (${def(w).name}).`)}
      await moveAfter(p,w,m,z);
      m={...m,from:now,to:z,zc:m.c.__zc}; // another Deep State may answer this new move; this one has used its offer
    }
  }
}
// Make the move: it stays its controller's card. Putting it into play is playing it (District, popularity, triggers, activation).
async function moveAfter(p,w,m,z){
  const c=m.c,a0=G.actor,f0=G.__fx;G.actor=p.idx;G.__fx=null;
  try{
    const o=G.players[c.owner];
    if(z==='play'){
      const d=await chooseDistrict(`${esc(def(c).name)}: put it in which District?`,i=>canPlayHere(o,i));if(d==null)return;
      removeCard(c);resetCard(c);c.faceUp=true;G.districts[d].cards.push(c);addPop(o,def(c).pop);log(`${def(c).name} (${o.name}'s) is played into ${G.districts[d].name} (${def(w).name}).`);onPlayed(c,d);await activateNow(c,o);return}
    if(z==='purge'||z==='discard'){
      if(inPlay(c)&&isUnit(c)){await killOrPurge({p,card:w,d:districtOf(w),did:true},c,z);return}
      if(z==='purge'){purge(c);return}
      log(`${def(c).name} goes to the discard pile (${def(w).name}).`);discardCard(c);return}
    const nm=movedName({...m,from:zoneKey(c)},p);const pub=nm&&(['play','discard','purge'].includes(zoneKey(c))||!!(c.rev&&c.rev.all));
    removeCard(c);resetCard(c);const own=G.players[c.owner];
    ({hand:own.hand,top:own.deck,classified:own.classified})[z].push(c);if(z==='top'&&pub)c.__publicTop=G.round;
    log(`${pub?`${own.name}'s ${def(c).name}`:`A card of ${own.name}'s`} goes to ${ZONE_TO[z].replace("Controller's","their controller's").replace("controller's deck","their deck").toLowerCase()} (${def(w).name}).`);zoneMoved(c,z);
  }finally{G.actor=a0;G.__fx=f0}
}
// Classified limit (designer ruling 2026-12-20): NO effect may put a card into a Classified zone that already holds its maximum. The card stays where it was, the step counts as not done.
function clsMax(p){return G&&G.campaign&&!G.campaign.features.classified?0:2}
function clsFull(o,c){return o.classified.length>=clsMax(o)&&!o.classified.includes(c)}
function clsBlocked(o,c,x){if(!clsFull(o,c))return false;if(!clsMax(o)){log(`${def(c).name} can't be Classified.`);return true}log(`${def(c).name} stays where it is: ${o.name}'s Classified zone is full (${o.classified.length}/${clsMax(o)})${x?' ('+cn(x)+')':''}.`);return true}
// Move a card to a zone by a card effect (hand, top, deck = shuffle in, discard = kill if a unit in play, purge, classified).
async function sendTo(x,t,zone,noRedirect,toCtl){
  if(inPlay(t)&&hasCant(t,'leavePlay')){log(`${cardLabel(t)} can't leave play.`);return false}
  if(zone==='classified'&&hasCant(t,'classify')){log(`${def(t).name} can't be Classified.`);return false}
  if(zone==='classified'&&clsBlocked(G.players[t.owner],t,x))return false;
  {const ev=await replaceEvent('zoneMove',{card:t,by:x.p.idx,zone,from:zoneKey(t)});if(ev===false)return false;t=ev.card;zone=ev.zone}
  if(zone==='classified'&&clsBlocked(G.players[t.owner],t,x))return false;
  if(zone==='play'){const o=G.players[t.owner];const d=await chooseDistrict(`${esc(def(t).name)}: put it in which District?`,i=>canPlayHere(o,i));const lbl=cardLabel(t);removeCard(t);resetCard(t);t.faceUp=true;G.districts[d].cards.push(t);onPlayed(t,d);log(`${lbl} is put into ${G.districts[d].name} (${cn(x)}).`);return true}
  if(zone==='purge'||zone==='discard'){if(!noRedirect||(inPlay(t)&&isUnit(t)))return await killOrPurge(x,t,zone);
    if(zone==='purge'){x.val=purgedAtk(t);log(`${cn(x)} purges ${cardLabel(t)}.`);purge(t);return true}
    const kill=inPlay(t)&&isUnit(t);log(kill?`${cn(x)} kills ${cardLabel(t)}.`:`${cardLabel(t)} goes to the discard pile (${cn(x)}).`);await toDiscardByEffect(t,kill);return true}
  const lbl=cardLabel(t);removeCard(t);resetCard(t);if(toCtl==='activator'&&(zone==='hand'||zone==='top'||zone==='deck'))t.owner=x.p.idx;const o=G.players[t.owner];
  if(zone==='deck'){o.deck.push(t);shuffleDeck(o);zoneMoved(t,'deck');log(`${lbl} is shuffled into ${o.name}'s deck (${cn(x)}).`);return true}
  ({hand:o.hand,top:o.deck,classified:o.classified})[zone].push(t);if(zone==='top')t.__publicTop=G.round;zoneMoved(t,zone);log(`${lbl} goes to ${ZONE_TO[zone]} (${cn(x)}).`);return true}
// Attack of a card about to be purged (Adrenochrome): its current Attack in play, else its printed Attack (non-units and printed * count 0).
function purgedAtk(t){if(inPlay(t))return atkOf(t);const a=def(t).atk;return typeof a==='number'?a:0}
// Kill (discard from play) or purge a target. A killOrPurge replacement effect can redirect it.
// Returns whether it happened to the ORIGINAL target (false = cancelled or redirected), so "did" in later steps is about that card.
async function killOrPurge(x,t,zone){
  const t0=t,z0=zone,done=()=>t===t0&&zone===z0;
  if(inPlay(t)&&isUnit(t)&&!(zone==='discard'&&selfHook(t,'notKilled'))){const ev=await replaceEvent('killOrPurge',{card:t,by:x.p.idx,zone});if(ev===false)return false;t=ev.card;zone=ev.zone}
  if(zone==='purge'){x.val=purgedAtk(t);log(`${cn(x)} purges ${cardLabel(t)}.`);purge(t);return done()}
  const kill=inPlay(t)&&isUnit(t)&&!selfHook(t,'notKilled');if(kill){x.lastOwner={c:t,o:t.owner};log(`${cn(x)} kills ${cardLabel(t)}.`)}else log(`${cardLabel(t)} goes to the discard pile (${cn(x)}).`);await toDiscardByEffect(t,kill);return done();
}
// Draw a red arrow from the ability's card to whatever it targets (cards in any zone, or players as 'p<idx>').
function arrowKey(c){if(!c||!G)return c&&c.uid;const z=zoneKey(c);return z==='discard'||z==='purge'?'z'+c.owner+','+z:c.uid}
// A copy of an ability's context (one player's part of it). root = the run it belongs to: a stack entry (arrow) made in the copy is stored there too, so runAbility's cleanup removes it.
const fork=(x,o)=>({...x,root:x.root||x,...o});
function showTarget(x,key){if(!G||G.sim||!x||!x.card)return;if(typeof key==='number'){const c=findCard(key);if(c)key=arrowKey(c)}const h=x.root||x;if(!x.stk&&h.stk)x.stk=h.stk;if(!x.stk){x.stk=h.stk={src:x.card.uid,tg:[],tmp:true};(G.stack=G.stack||[]).push(x.stk);setTimeout(()=>{if(G&&G.stack&&h.stk&&h.stk.tmp&&!h.__run){const i=G.stack.indexOf(h.stk);if(i>=0){G.stack.splice(i,1);render()}}},1500)}if(!x.stk.tg.includes(key))x.stk.tg.push(key);render()}
// Give people time to see the arrow when an AI picks a target.
function aiTargetPause(){const a=G&&G.actor!=null&&G.players[G.actor];return !G.sim&&a&&a.ai?new Promise(r=>setTimeout(r,700)):null}
// A card worth silencing: not already silenced, and it has abilities or Entrenched to lose (AI targeting).
function silenceable(c){if(c.silenced)return false;const r=def(c).rule||{};return (r.abilities||[]).some(a=>a.on!=='note'&&a.on!=='bought'&&a.on!=='buyCost')||!!r.entrenched||!!r.entX||(c.entX>0)||persistEntrench(c)}
// Colin: a human chooses whether a card activates as it is played; if not, it stays unactivated and can be activated later in their Activate step.
async function askActivateOnPlay(c,p,auto){if(!def(c).act)return true;if(!actPayable(c,p)){log(`${p.name} can't pay for ${def(c).name}'s Activate.`);return false}if(auto)return true;if(typeof isAI==='function'&&isAI(p))return typeof aiWantsActivate==='function'?aiWantsActivate(c,p):true;if(G.sim)return true;const a0=G.actor;G.actor=p.idx;try{const v=await choose(`${esc(p.name)}: ${esc(def(c).name)} was played. Activate it now?`,[{label:'Activate',value:1,primary:true},{label:'Not now',value:2}]);if(v!==1){log(`${p.name} plays ${def(c).name} without activating it.`);return false}return true}finally{G.actor=a0}}
// Choices made as a card enters play (ability flag first: Think Tank's card type) resolve before that card can activate. A card with no Activate of its own is left unused (not marked activated), so it can still use a granted one (Dove etc.) this turn.
async function enterFirst(c){for(;;){const i=(G.pending||[]).findIndex(q=>q.c===c&&q.first);if(i<0)return;const q=G.pending.splice(i,1)[0];await q.fn(q.c)}}
async function activateNow(c,p,auto){if(!inPlay(c)||c.silenced)return;await enterFirst(c);if(!inPlay(c)||!def(c).act)return;if(!(await askActivateOnPlay(c,p,auto)))return;c.activated=true;c.acts=(c.acts||0)+1;log(`${p.name}'s ${def(c).name} activates as it is played.`);fireEvent('activated',{card:c,by:p.idx});await def(c).act({p,card:c,d:districtOf(c)});return true}
async function toDiscardByEffect(c,killed){if(inPlay(c)&&hasCant(c,'leavePlay')){log(`${def(c).name} can't leave play.`);return}const wasIn=inPlay(c);const d0=districtOf(c);if(killed&&selfHook(c,'notKilled'))killed=false;/* e.g. Ghostly Grifter: put into discard, not killed */discardCard(c);if(killed&&wasIn)fireEvent('killed',{card:c,d:d0,by:G.actor!=null?G.actor:c.owner});if(def(c).onDiscard&&!c.silenced)await def(c).onDiscard(c)}
// A yes/no asked by a policy: answered with Yes / No buttons on that District's policy bar (a table prompt like picking a target; guests answer it through G.target).
function polYesno(x,s){const q=s.a==='swap'?'Swap 1 of your cards here for the top card of your deck':stepText({...s,may:false,if:undefined}).replace(/<[^>]*>/g,'').replace(/^\s*\S/,m=>m.toUpperCase());return choose(`${cn(x)}: ${esc(stepText(s))}?`,[{label:'Yes',value:true,primary:true},{label:'No',value:false}],{pick:{yesno:true,pol:x.polD,hint:q+'?'}})}
async function runSteps(x,steps){
  for(let i=0;i<(steps||[]).length;i++){const s=steps[i];
    if(G.over)return;
    // "asPlayed" gainFaction after a play step: the type is chosen and given by the play step itself, before the card enters.
    if(s.asPlayed&&i&&steps[i-1].a==='play')continue;
    x.gainNext=s.a==='play'&&steps[i+1]&&steps[i+1].asPlayed?steps[i+1]:null;
    if(s.if&&!cond(s.if,x)){continue}
    if(x.copy&&s.tgt==='self'&&(s.a==='untap'||(s.a==='setStatus'&&s.status==='activated')))continue; // "activate again" on a copied card would clear the card's own used mark
    if(s.may){const pc=stepPayCost(x,s);if(pc&&!canPay(x.p,pc)){log(`${x.p.name} can't pay ${payText(pc)} (${cn(x)}).`);x.did=false;continue}}
    const onYes=s.may&&x.ab&&x.ab.onYes;
    if(s.may&&!(x.preMay&&x.preMay.has(s)?x.preMay.get(s):onYes&&x.p.ai?botPurges(x.p,x.last):await (x.polD!=null?polYesno(x,s):yesno(`${cn(x)}: ${stepPayCost(x,s)?`pay ${stepPayCost(x,s).pop} popularity`:esc(onYes&&x.last?'purge '+def(x.last).name:stepText(s))}?`)))){x.did=false;continue}
    if(onYes)onceUsed(x.card,x.ab);
    x.curStep=s;await runPrims(x,s);x.curStep=null;commit(x);render();
  }
}
// Run one step: keywords and old action names are expanded into primitive steps first.
// R19: a step that GIVES votes or attack to a chosen card is placed with that icon on the cursor (no banner text at all).
function tokOf(pr){if(!pr||pr.a!=='modify'||pr.remove)return null;const n=typeof pr.n==='number'?pr.n:1;if(!(n>0))return null;if(pr.stat==='votes')return {k:'up',n};if(pr.stat==='atk')return {k:'down',n};return null}
async function runPrims(x,s){for(const rs of resolveStep(s)){if(G.over)return;if(rs.if&&!cond(rs.if,x))continue;const P=PRIM[rs.a];if(P){x.prim=rs;const po=x.opt,pm=x.must;x.opt=stepOpt(s,rs);x.must=pm||mustStep(x,s,rs);const pv=window.CURSRC,pk=window.CURKW,pt=window.CURTOK,pp=window.CURPRE;window.CURPRE=x.preQ&&x.curStep?x.preQ.get(x.curStep)||null:null;window.CURSRC=x.card&&x.card.kind!=='policy'&&x.card.uid!=null?x.card.uid:null;window.CURKW=kwOf(rs);window.CURTOK=tokOf(rs);try{await P.run(x,rs)}finally{x.opt=po;x.must=pm;window.CURSRC=pv;window.CURKW=pk;window.CURTOK=pt;window.CURPRE=pp}}}}
// R1/R2: ONE affordability check for costs {money:n,pop:n}, used by the activation rules (actPayable), the UI (actEntries, actionable, hasActsLeft), the bots and runAbility.
// PAYING popularity needs enough of it: the result must stay >= -10 (paying down to exactly -10 is fine). LOSING popularity (an effect, a negative printed
// popularity) is never blocked; addPop clamps at -10. So only costs (ab.pay, "you may pay" steps) go through here.
function canPay(p,pay){if(!pay)return true;if(pay.money&&p.money<pay.money)return false;if(pay.pop&&p.pop-pay.pop<-10)return false;return true}
const payText=pay=>[pay.money?'$'+pay.money:'',pay.pop?pay.pop+' popularity':''].filter(Boolean).join(' and ');
// Can this card's Activate be used by p right now? pk = the wanted Activate (index among its Activates), else any Activate that is still unused.
function actPayable(c,p,pk){const acts=(def(c)&&def(c).acts)||[];if(!acts.length)return true;const idx=pk!=null&&acts[pk]?[pk]:acts.map((a,i)=>i);const free=idx.filter(i=>!(c.usedAct&&c.usedAct[i]));return (free.length?free:idx).some(i=>canPay(p,acts[i].pay)&&actOpen(c,acts[i],p))}
// A "you may lose N popularity (pay)" step (Panther): the cost, so it can be refused when it is unaffordable.
function stepPayCost(x,s){const r=resolveStep(s)[0];if(!r||r.a!=='gain'||r.res!=='pop'||(r.who&&r.who!=='me')||r.give)return null;const n=num(x,r.n);return n<0?{pop:-n}:null}
async function runAbility(c,ab,p,d,extra){
  const x={p:p||G.players[c.owner],card:c,d:d==null?districtOf(c):d,ab,did:true,__run:true,vars:{},polD:ab.polD!=null?ab.polD:(c.kind==='policy'?c.district:null),...(extra||{})};const prevActor=G.actor;G.actor=x.p.idx;G.abDepth=(G.abDepth||0)+1;const curPre0=window.CURPRE;window.CURPRE=null;const g=G,fx0=g.__fx;try{
  if(G.abDepth>60){log(`${cn(x)}: ability chain too deep, skipped.`);return}
  g.__fx=null; // nothing is collected until this ability's own steps run
  // A card ability that goes on the stack checks its condition when it RESOLVES, so a Classified response can turn it on (or off). (Policies and quiet abilities are not card abilities.)
  const stacks=(ab.on==='activate'||ab.on==='phaseEnd')&&c.kind!=='policy'&&!ab.quiet;
  const why=unmetWhy(x,ab);if(why&&!(stacks&&canAnyoneRespond())){log(why);return}
  x.late=!!why;
  if(ab.pay){if(!canPay(x.p,ab.pay)){log(`${x.p.name} can't pay ${payText(ab.pay)}.`);return}if(ab.pay.money){x.p.money-=ab.pay.money;log(`${x.p.name} pays $${ab.pay.money}.`)}if(ab.pay.pop){addPop(x.p,-ab.pay.pop);log(`${x.p.name} pays ${ab.pay.pop} popularity.`)}}
  if(stacks){ // (policies and quiet abilities: no stack, no Classified responses)
    // Targets are chosen before the ability resolves, then any player may respond with Classified cards.
    x.stk={src:c.uid,tg:[]};(G.stack=G.stack||[]).push(x.stk);render();
    x.pre=new Map();x.preEach=new Map();
    if(!(await preSteps(x,ab.do)))return;
    if(G.over)return;
    const z0=zoneKey(c),d0=districtOf(c),g0=c.zgen||0;
    if(await responseWindow(def(c).name))commit(x);
    if(G.over)return;
    if(zoneKey(c)!==z0||districtOf(c)!==d0||(c.zgen||0)!==g0){log(`${def(c).name} moved before its ability resolved, so the effect is canceled.`);return}
    if(c.silenced){log(`${def(c).name} lost its abilities before its ability resolved, so the effect is canceled.`);return}
    G.actor=x.p.idx;
    const still=unmetWhy({p:x.p,card:c,d:x.d,ab,did:true,vars:{},polD:x.polD},ab);if(still){log(still);return}
  }
  g.__fx=fxFor(x);
  await runSteps(x,ab.do);
  const fx=g.__fx;g.__fx=null;if(fx&&fx.m.length)await offerMoves(fx.p,fx.m);
  }catch(e){if(e!==BACK_OUT||!x.undo||x.undo.taken)throw e;x.undo.restore();log(`${x.p.name} cancels: ${cn(x)}'s Activate is taken back.`);
  }finally{g.__fx=fx0;window.CURPRE=curPre0;if(x.stk&&G.stack){const i=G.stack.indexOf(x.stk);if(i>=0)G.stack.splice(i,1);render()}G.actor=prevActor;if(--G.abDepth<=0){G.abDepth=0;await endIfLost()}if(G.limbo&&G.limbo.length){G.limbo.forEach(c=>{if(G.campaign)campaignShopBack(c.id,c);else G.shop.push(c.id);log(`${def(c).name} goes back to the shop.`)});G.limbo=[]}}
}
async function runTrigger(c,on){
  if(c.silenced)return;if(on==='phaseEnd')c.peRound=G.round;
  for(const ab of (def(c).rule.abilities||[]).filter(a=>a.on===on||(a.on==='discardOrPurge'&&(on==='discard'||on==='purge'))))await runAbility(c,ab);
}
const EVENTS={gainVotes:'A card gains votes',entersVotes:'A card enters a District with votes',purged:'A card is purged',killed:'A unit is killed',killOrPurge:'A card is killed or purged',activated:'A card is activated',targeted:'A card is targeted by an ability',playerTargeted:'A player is targeted by an ability',classifiedPlayed:'A Classified card is played',played:'A card is played into a District',unitPlayed:'A unit is played into a District',gainMoney:'$ is gained from a card effect or corporation',corpCreated:'A corporation is created',corpSold:'A corporation is sold',corpDestroyed:'A corporation is destroyed',becamePresident:'A player becomes President',bought:'A card is bought ("by you" = you buy a card)'};
const TRIG_MENU={whileInPlay:'While this is in play',activate:'Activate',zoneAct:'Activate from another zone (hand, discard, purge pile, Classified)',phaseEnd:'Phase End',turnStart:'At the start of the turn (after drawing)',controllerPhaseEnd:'Phase End, if someone controls this District (that player runs it)',electionStart:'At the start of the Election',zone:'When this card is put into a zone',targeted:'When this card is targeted',replace:'Replacement effect (instead of an event)',buyCost:'Additional cost to buy this card',bought:'When you buy this card',note:'Rule text only (you apply it by hand)'};
const WIP_KIND={whenever:'Whenever an event happens',persistent:'Persistent effect'};
const EV_SCOPE={self:'To this card',any:'Anywhere, by anyone',here:'Here (in this District)',mine:'By you',mineHere:'By you, here',mineOther:'By you, in another District',opp:'By an opponent',oppMine:'By an opponent, to your card'};
/* ---------- MODS: persistent effects. MODS.name={hook,label,params,scope,text(a,who),atk/votes(...),ai}. The engine reads them only through the fixed hooks:
   atk (persistAtk), votes (persistVotes), entrench (persistEntrench), allTypes (hasAllTypes), gainFaction (factionsOf), cant (hasCant), skipDiscard (skipDiscardMod),
   grantAbility (grantedActs), grantEntrench (applyEntrenchGrants), triggerTimes (discardDoublers), seeZone (seesHidden), countIn (isEverywhere),
   atkCounts (atkElsewhere), canOverthrow (canOverthrow), onBuy (shopRefreshCard). The editor, persistText and the editor's parameter lists are all generated from this table. ---------- */
// The faction a gainFaction effect gives: a name, or a card variable (var:type) of the card it is on (nothing while unset).
function modFaction(s,a){const g=a.gfac||'Fascist';if(g==='chosen'||String(g).startsWith('var:'))return (s.vars||{})[g==='chosen'?'type':g.slice(4)]||null;return g}
const nPlus=a=>(+a.n>=0?'+':'')+(a.n||0);
const MODS={ // MODS.name = {hook, label, params, [scope:false], [hook function], text, ai}; the hook is the question the engine asks (modList(hook)).
  // stats: Attack and votes
  atkPlus:{hook:'atk',label:'Units get + Attack',params:[P_N],atk:(r,a)=>{r.plus+=+a.n||0},text:(a,w)=>`Persistent: ${w} get ${nPlus(a)} Attack`,ai:{tags:['atk']}},
  atkSet:{hook:'atk',label:'Units have Attack equal to',params:[P_N],atk:(r,a)=>{r.set=+a.n||0},text:(a,w)=>`Persistent: ${w} have ${a.n||0} Attack`,ai:{tags:['atk']}},
  atkDouble:{hook:'atk',label:'Units have double Attack',params:[],atk:r=>{r.dbl++},text:(a,w)=>`Persistent: ${w} have double Attack`,ai:{tags:['atk']}},
  noBonus:{hook:'atk',label:'Units lose bonus Attack',params:[],atk:r=>{r.noBonus=true},text:(a,w)=>`Persistent: ${w} lose bonus Attack`,ai:{tags:['atk']}},
  atkToVotes:{hook:'atkToVotes',label:'Units here gain votes instead of Attack',params:[],scope:false,text:()=>'If a unit here would gain Attack instead it gains that many votes.',ai:{tags:['atk','votes']}},
  votesPlus:{hook:'votes',label:'Cards have + votes',params:[P_N],votes:a=>+a.n||0,text:(a,w)=>`Persistent: ${w} have +${a.n||0} vote(s)`,ai:{tags:['votes']}},
  // status: Entrench, types, can't, extra Activates
  entrench:{hook:'entrench',label:'Cards are Entrenched',params:[['faceUp','check','Only face-up cards']],text:(a,w)=>`Persistent: ${w} are Entrenched`,ai:{tags:['entrench']}},
  allTypes:{hook:'allTypes',label:'Has all card types',params:[],scope:false,text:()=>'Has all card types',ai:{tags:['faction']}},
  typesAll:{hook:'typesAll',label:'Cards of a faction have all card types',params:[['faction','facP','Faction']],scope:false,text:a=>`${a.faction}s have all card types`,ai:{tags:['faction']}},
  purgeToDiscard:{hook:'purgeToDiscard',label:'When purged, it is put into its owner\'s discard pile (its purge trigger still fires)',params:[],scope:false,text:()=>'When purged, put this into your discard pile.',ai:{tags:['trigger']}},
  notKilled:{hook:'notKilled',label:'Being put into discard does not count as being killed (no kill triggers, replacements or Killed events)',params:[],scope:false,text:()=>'Being put into discard does not count as being killed.',ai:{tags:['trigger']}},
  gainFaction:{hook:'gainFaction',label:'Cards gain a faction type',params:[['gfac','gfacP','Faction']],text:(a,w)=>`Persistent: ${w} also count as ${a.gfac==='var:type'||a.gfac==='chosen'?'the chosen type':a.gfac||'Fascist'}`,ai:{tags:['faction']}},
  cant:{hook:'cant',label:"Can't (choose below)",params:[['cant','cantSel',"Can't"]],text:a=>CANTS[a.cant||'targetOpp'],ai:{tags:['cant']}},
  grantAct:{hook:'grantAbility',label:'Cards of a faction (and its corporations) have an extra Activate',params:[['gfac','gfacP','Faction'],['quiet','check','Quietly (no Activated event, no Classified responses; the card may still use extra activations)']],steps:true,text:a=>a.scope==='district'?`${a.gfac||'Progressive'} cards here have Activate: ${(a.do||[]).map(stepText).join(', then ')}.`:`${a.gfac||'Progressive'}s in play (including ${a.gfac||'Progressive'} corporations) have Activate: ${(a.do||[]).map(stepText).join(', then ')}. This is the only Activate ability that card may use this turn if used.`,ai:{tags:['activate']}},
  entrenchX:{hook:'grantEntrench',label:'Cards gain an Entrench counter (Entrench X, once per card while this is in play)',params:[P_N],text:(a,w)=>`Persistent: ${w} gain Entrench ${a.n||1} (once each, while this is in play)`,ai:{tags:['entrench']}},
  // player and game rules: clean up, triggers, information, Districts, elections, shop
  skipDiscard:{hook:'skipDiscard',label:'Its controller may skip discarding at every Clean up while this is in play',params:[],scope:false,text:()=>'While this is in play under your control, you may skip discarding at Clean up.',ai:{tags:['deck']}},
  doubleDiscard:{hook:'triggerTimes',label:'Your abilities that trigger from a card going to a discard pile trigger twice',params:[],scope:false,text:()=>'Abilities you control that trigger from a card being discarded or entering a discard pile trigger an extra time.',ai:{tags:['trigger']}},
  seeHidden:{hook:'seeZone',label:'You can see Classified cards and the top card of each deck',params:[],scope:false,text:()=>"You may look at Classified cards and the top of players' decks.",ai:{tags:['info']}},
  allDistricts:{hook:'countIn',label:'Counts as being in all Districts',params:[],scope:false,text:()=>'Counts as being in all Districts',ai:{tags:['district']}},
  atkElsewhere:{hook:'atkCounts',label:"This unit's Attack counts toward every other District, not its own",params:[],scope:false,text:()=>"This unit's Attack counts toward every other District instead of its own.",ai:{tags:['district']}},
  noOverthrow:{hook:'canOverthrow',label:'You cannot overthrow elections',params:[],scope:false,text:()=>'You cannot overthrow elections.',ai:{tags:['president']}},
  shopRefresh:{hook:'onBuy',label:'When you would buy, once per turn refresh any number of shop cards',params:[],scope:false,text:()=>'When you would buy, once per turn you may refresh any number of shop cards.',ai:{tags:['shop']}},
  // District rules (policies; cards may use them too)
  shopSlots:{hook:'shopSlots',label:'This District holds shop cards',params:[['n','num','Held cards'],['buy','check','Its controller may buy them in Buy']],scope:false,text:a=>`Holds ${a.n??1} shop card${(a.n??1)===1?'':'s'} here.${a.buy?' Its controller may buy them.':''}`,ai:{tags:['shop']}},
  playLimit:{hook:'canPlay',label:'Each player may play only N cards here a turn (0 = none)',params:[['n','num','Cards a turn']],scope:false,text:a=>(a.n??1)<=0?'Cards can not be played here.':`Each player may only play ${a.n??1} card${(a.n??1)===1?'':'s'} here a turn.`,ai:{tags:['play']}},
  keepVotes:{hook:'votePickup',label:'Votes here are not picked up at the election',params:[],scope:false,text:()=>"Players can't pick up votes here.",ai:{tags:['votes']}},
  freeClassified:{hook:'popCost',label:'Classified cards played here do not cost popularity',params:[],scope:false,text:()=>'Classified cards played here do not cost popularity.',ai:{tags:['pop']}},
  controlByPop:{hook:'controlRule',label:'Control of this District goes by popularity of the cards in it (not Attack)',params:[],scope:false,text:()=>'Control of this District is determined by popularity of the cards in it.',ai:{tags:['district']}},
  corpCap:{hook:'corpCap',label:'At most N corporations here (0 = none can be created or moved here)',params:[['n','num','Corporations']],scope:false,text:a=>(a.n??0)<=0?'No corporation can be created or moved here.':`At most ${a.n} corporation${a.n===1?'':'s'} here.`,ai:{tags:['corp']}},
  noChoose:{hook:'noChoose',label:'Cards cannot be chosen by anything (picked as a target or to receive votes/Attack)',params:[],text:(a,w)=>`Persistent: ${w} cannot be chosen`,ai:{tags:['cant']}},
  stripEntrench:{hook:'noEntrench',label:'Cards lose Entrench (they never stay Entrenched)',params:[],text:(a,w)=>`Persistent: ${w} lose Entrench`,ai:{tags:['entrench']}},
  extraAct:{hook:'extraAct',label:'Cards may activate extra times (optionally only for the player with the least/most VP)',params:[['n','num','Extra activations'],['who','whoRank','Only for']],text:(a,w)=>`Persistent: ${w} may activate ${a.n??1} extra time(s)${a.who?' (only for each player with the '+(a.who==='leastVP'?'least':'most')+' VP)':''}`,ai:{tags:['activate']}},
  // on entering a District
  enterAtk:{hook:'enter',label:'Units played into the District gain + Attack (a counter that stays)',params:[P_N,['faction','facP','Only faction']],scope:false,enter:(a,c,s)=>{if(!isUnit(c)||(a.faction&&!factionsOf(c).includes(a.faction)))return;if(gainAtk(c,+a.n||0))log(`${def(c).name} gains ${nPlus(a)} Attack from ${s.kind==='policy'?'the policy':def(s).name} in ${G.districts[districtOf(c)].name}.`)},text:a=>`${a.faction?a.faction+' units':'Units'} played here gain ${nPlus(a)} Attack.`,ai:{tags:['atk']}},
  enterGain:{hook:'enter',label:'Cards played into the District give their controller a resource',params:[['res','resEnter','Gives'],P_N,['faction','facP','Only faction']],scope:false,enter:(a,c,s)=>{if(a.faction&&!factionsOf(c).includes(a.faction))return;const o=G.players[c.owner],n=+a.n||0;if((a.res||'money')==='pop')addPop(o,n);else o.money+=n;log(`${o.name} gains ${a.res==='pop'?n+' popularity':'$'+n} from ${s.kind==='policy'?'the policy':def(s).name} in ${G.districts[districtOf(c)].name}.`)},text:a=>`${a.faction?a.faction+' cards':'Cards'} played here give ${a.n??1} ${a.res==='pop'?'popularity':'$'}.`,ai:{tags:['resource']}}
};
const PMODS=Object.fromEntries(Object.entries(MODS).map(([k,m])=>[k,m.label]));
// All active persistent abilities with this hook: [[card, ability, MODS entry]] (face-up, not silenced, condition met).
const modList=hook=>persistList(hook).map(([s,a])=>[s,a,MODS[a.mod]]);
// The first active persistent ability with this hook on this card itself.
function selfHook(c,hook){if(!c.faceUp||c.silenced||!G||!G.districts)return null;const r=def(c).rule;for(const a of (r&&r.abilities)||[])if(a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].hook===hook&&(!a.if||cond(a.if,{p:G.players[c.owner],card:c,d:districtOf(c)})))return a;return null}
const PSCOPE={everyFaction:'All cards of a faction',district:'Every card in this District (policies use this)',self:'This card',myUnits:'Your units',myUnitsHere:'Your units here',unitsHere:'All units here',oppUnitsHere:"Opponents' units here",othersFaction:'Your other cards of a faction',allFaction:'Other cards of a faction (anyone)'};
const ALL_TYPES=['Progressive','Fascist','Foreigner','Corporate','Conspiracy','Citizen','Cabal','Parasite','Child'];
// Granted Activates: by faction anywhere (cards), or by scope 'district' (policies): only for cards in that District (c given).
function grantedActs(fac,c){if(!G||!G.districts)return [];return modList('grantAbility').filter(([s,a])=>(a.do||[]).length&&(!fac||fac.includes(a.gfac||'Progressive'))&&(a.scope!=='district'||(c&&!c.silenced&&c.faceUp&&pApplies(s,a,c)))).map(([s,a])=>[s,a])}
async function useGranted(c,s,a,p){if(c.owner!==p.idx){log(`${p.name} can't use a granted Activate on ${def(c).name}: ${G.players[c.owner].name} controls it.`);return}const u=p.ai?null:undoPoint(p,c);c.activated=true;c.acts=(c.acts||0)+1;c.grantUsed=true;if(!a.quiet)c.grantRound=G.round;log(`${p.name} uses ${def(s).name}'s granted Activate on ${def(c).name}.`);if(!a.quiet)fireEvent('activated',{card:c,by:p.idx});await runAbility(c,{on:'activate',do:a.do,quiet:a.quiet,polD:s&&s.kind==='policy'?s.district:null},p,undefined,{undo:u})}
const CANTS={targetOpp:"Can't be targeted by opponents",targetAny:"Can't be targeted",leavePlay:"Can't leave play",classify:"Can't be Classified"};
function hasCant(c,k){if(k==='classify'&&G&&G.campaign&&!G.campaign.features.classified)return true;if(!c||c.silenced)return false;if(c.cants&&c.cants[k])return true;const r=(k==='targetOpp'||k==='targetAny')&&!(G&&G.districts&&inPlay(c))?null:def(c).rule; // a printed "can't be targeted" works while the card is in play
  if(r&&(r.abilities||[]).some(a=>a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].hook==='cant'&&a.cant===k&&(a.scope||'self')==='self'&&(!a.if||(inPlay(c)&&cond(a.if,{p:G.players[c.owner],card:c,d:districtOf(c)})))))return true;
  if(!G||!G.districts||!inPlay(c))return false;return modList('cant').some(([s,a])=>a.cant===k&&s!==c&&pApplies(s,a,c))}
// G.cleanDbl: [[uid,owner]] of the doubling sources in play when Clean up started. Everything a Clean up discards leaves at the same time, so they count until the hand is discarded.
const liveDoublers=()=>modList('triggerTimes').map(([s])=>[s.uid,s.owner]);
function discardDoublers(pi){if(!G||!G.districts||pi==null)return 0;return new Set([...liveDoublers(),...(G.cleanDbl||[])].filter(([,o])=>o===pi).map(([u])=>u)).size}
// One event payload for every event: ev = {card|null, corp?, faction? (a corporation's type), d, owner, by, src?, from?, to?, amount?}. (Old form fireEvent(name,card,by) is still accepted: tests/coverage.cjs uses it.)
function fireEvent(name,ev,by){
  if(!G||!G.districts)return;if(ev&&ev.uid!=null)ev={card:ev,by};else{ev=ev||{};if(by!==undefined&&ev.by==null)ev.by=by}
  if(!G.sim&&typeof sfxEvent==='function')sfxEvent(name);if(!G.sim&&typeof botTalk==='function')botTalk(name,ev);
  const card=ev.card||null;if(card){if(ev.owner==null)ev.owner=card.owner;const dd=districtOf(card);if(dd>=0)ev.d=dd;else if(ev.d==null)ev.d=-1}else if(ev.d==null)ev.d=-1;
  const now=Date.now();if(!G.evT||now-G.evT>3000){G.evT=now;G.evCount=0}if(++G.evCount>300)return;
  const evs=[name];if(name==='killed'||name==='purged')evs.push('killOrPurge');if(name==='played'&&card&&isUnit(card))evs.push('unitPlayed');
  for(const L of [...polSrcs(),...G.districts.flatMap(d=>d.cards)])if(L.faceUp&&!L.silenced)for(const ab of def(L).rule.abilities||[]){
    if(ab.on!=='whenever'||!evs.includes(ab.event))continue;
    if(ab.event==='purged'&&L===card)continue;
    const ld=districtOf(L),cd=ev.d;const mine=ev.by===L.owner;
    const sc=ab.scope||'any';if(sc==='self'&&card!==L)continue;
    if(sc==='here'&&cd!==ld)continue;if(sc==='mine'&&!mine)continue;if(sc==='mineHere'&&!(mine&&cd===ld))continue;if(sc==='mineOther'&&!(mine&&cd!==ld))continue;if(sc==='opp'&&mine)continue;if(sc==='oppMine'&&(mine||ev.owner!==L.owner))continue;
    if(ab.faction&&!(card?factionsOf(card):[ev.faction]).includes(resF(ab.faction,L)))continue; // ev.faction: a corporation's type (core.js corpActivated)
    if(L===card&&sc!=='self'&&(name==='activated'?ab.notSelf===true:(ab.notSelf!==false&&name!=='purged')))continue;
    if(ab.outsideElection&&G.phase==='Election')continue; // judged when it happens, not when the trigger resolves
    if(ab.cardsOnly&&!card)continue; // corporations are not cards: they neither trigger nor use up the once per turn
    if(ab.once&&(ab.onYes?onceSpent(L,ab):onceUsed(L,ab)))continue; // onYes (Fentanyl): used up only by saying yes
    const reps=(name==='killed'||ab.event==='killed')?1+discardDoublers(L.owner):1;
    for(let k=0;k<reps;k++)G.pending.push({c:L,fn:L=>{if(!inPlay(L)||(ab.onYes&&(onceSpent(L,ab)||(card&&!canBePurged(card)))))return;log(`${def(L).name} triggers (${EVENTS[ab.event].toLowerCase()})${k?' again (copied)':''}.`);return runAbility(L,ab,L.kind==='policy'?G.players[ev.by!=null?ev.by:ev.owner!=null?ev.owner:G.president]:null,null,{last:card&&findCard(card.uid)?card:null,src:ev.src||null,ev})}});
  }
}
// Persistent "Entrench X" grants (mod entrenchX): each card in scope gets the counter once while the source is in play.
function applyEntrenchGrants(){if(!G||!G.districts)return;const lst=modList('grantEntrench').map(([s,a])=>[s,a]);
  for(const c of allInPlay()){const g=c.entGrant;if(g&&!lst.some(([s,a])=>s.uid===g.src&&c!==s&&pApplies(s,a,c))){if((c.entX||0)>0){c.entX=Math.max(0,c.entX-g.inc);c.entGiven=false;log(`${cardLabel(c)} loses the Entrench it was granted (its source left play or was silenced).`)}delete c.entGrant}}
  for(const [s,a] of lst)for(const c of allInPlay())if(!c.entGiven&&c!==s&&pApplies(s,a,c)){const b=c.entX||0;c.entGiven=true;c.entX=Math.max(b,+a.n||1);c.entGrant={src:s.uid,inc:c.entX-b};log(`${cardLabel(c)} gains Entrench ${+a.n||1} (${def(s).name}).`)}}
/* ---------- votes on cards: EVERY place that puts votes on a card goes through addVotes (AI OVERLORDS, Canvasser) ----------
   'gainVotes' = counters added to a card in play. 'entersVotes' = a card arrives in a District (played, revealed or moved there) showing votes.
   A printed or continuous vote that switches on (a "Has 1 vote if ..." condition) is not a gain. */
function addVotes(c,n){c.votes=(c.votes||0)+n;if(n>0&&inPlay(c)&&c.faceUp)fireEvent('gainVotes',{card:c,by:c.owner,amount:n})}
function votesEntered(c){if(!inPlay(c)||!c.faceUp)return;const n=votesOn(c);if(n>0)fireEvent('entersVotes',{card:c,by:c.owner,amount:n})}
/* ---------- policies are rule data (data/policies.js): each District's policy has a source {kind:'policy',district} that the same machinery treats like a face-up card ---------- */
const POLDEFS={0:{id:0,name:'No policy',f:'None',text:'No policy yet.',rule:{abilities:[]},factions:[]}};
function compilePolicy(p){const r=normRule(clone(ruleFor(p.name)));r.abilities=r.abilities||[];POLDEFS[p.id]={id:p.id,name:p.name,f:p.f,text:p.text,rule:r,factions:[],status:ruleStatus(r),auto:describeRule(r)}}
function compilePolicies(){POLICY_DATA.forEach(compilePolicy)}
const POLSRC=new WeakMap();
function polSrc(D){const p=D&&D.policy;if(!p||p.none||!POLDEFS[p.id])return null;let s=POLSRC.get(p);if(!s||s.district!==D.idx){s={kind:'policy',uid:'pol'+D.idx,pid:p.id,id:'policy:'+p.id,district:D.idx,owner:-1,faceUp:true,silenced:false,vars:{},cants:{},votes:0,atkMod:0,activated:false,extraFac:[],extraFacTurn:[],entX:0};POLSRC.set(p,s)}return s}
const polSrcs=()=>G&&G.districts?G.districts.map(polSrc).filter(Boolean):[];
const ctxOf=s=>({p:G.players[s.owner]||G.players[G.president],card:s,d:districtOf(s)});
// Active persistent abilities of a District that answer a District question (hook): its policy and the face-up cards in it. [[source, ability, MODS entry]]
function distMods(hook,d){if(!G||!G.districts||d==null||d<0)return [];const D=G.districts[d];if(!D)return [];const out=[];
  const add=s=>{for(const a of def(s).rule.abilities||[]){const M=a.on==='persistent'&&MODS[a.mod];if(M&&M.hook===hook&&(!a.if||cond(a.if,ctxOf(s))))out.push([s,a,M])}};
  const ps=polSrc(D);if(ps)add(ps);for(const c of D.cards)if(c.faceUp&&!c.silenced)add(c);return out}
// Shop cards a District holds: {n, buy} (buy = its controller at this turn's election may buy them in Buy).
function slotRule(d){const m=distMods('shopSlots',d);return {n:m.reduce((v,[s,a])=>Math.max(v,a.n??1),0),buy:m.some(([s,a])=>a.buy)}}
function canPlayLimit(p,d){return distMods('canPlay',d).every(([s,a])=>G.districts[d].cards.filter(c=>c.owner===p.idx&&c.played===G.round).length<(a.n??1))}
const votesStay=d=>distMods('votePickup',d).length>0;
const popCostWaived=d=>distMods('popCost',d).length>0;
const controlRule=d=>distMods('controlRule',d).length?'pop':'attack';
function corpCap(d){const m=distMods('corpCap',d);return m.reduce((v,[s,a])=>Math.min(v,a.n??0),3)}
const stripsEntrench=c=>inPlay(c)&&modList('noEntrench').some(([s,a])=>pApplies(s,a,c));
const noChoose=()=>{const L=modList('noChoose');return L.length?c=>inPlay(c)&&L.some(([s,a])=>pApplies(s,a,c)):()=>false};
const whoRankOK=(w,p)=>!w||(w==='leastVP'?p.vp===Math.min(...G.players.map(q=>q.vp)):w==='mostVP'?p.vp===Math.max(...G.players.map(q=>q.vp)):true);
// extraAct: a shared budget of extra activations (n per turn) for the player in that District, not per card. Spent by applyTool 'act' (useExtraAct).
function extraActs(c){if(!inPlay(c))return 0;return modList('extraAct').filter(([s,a])=>pApplies(s,a,c)&&whoRankOK(a.who,G.players[c.owner])).reduce((v,[s,a])=>v+(a.n??1),0)}
const xaKey=c=>c.owner+':'+G.districts.findIndex(d=>d.cards.includes(c));
function extraLeft(c){return inPlay(c)?extraActs(c)-((G.xUsed&&G.xUsed[xaKey(c)])||0):0}
function useExtraAct(c){G.xUsed=G.xUsed||{};const k=xaKey(c);G.xUsed[k]=(G.xUsed[k]||0)+1}
// Can this card still be activated this turn (first time, an unused own ability, or an extra activation from the District's shared budget)?
function ownActsLeft(c){const a=def(c).acts||[];if(a.length<2||c.exclUsed)return false;return a.some((x,i)=>!(c.usedAct&&c.usedAct[i]))}
const ownLeftNow=c=>ownActsLeft(c)&&c.grantRound!==G.round&&!c.grantUsed;
const actsLeftOn=c=>!c.activated||ownLeftNow(c)||extraLeft(c)>0;
function onEnterHere(c,d){for(const [s,a,M] of distMods('enter',d))M.enter(a,c,s)}
// The hook is filtered BEFORE any condition is evaluated, so a condition that reads Entrench (Unhoused's selfEnt) cannot recurse.
function persistList(hook){return G&&G.districts?[...polSrcs(),...G.districts.flatMap(d=>d.cards).filter(s=>s.faceUp&&!s.silenced)].flatMap(s=>(def(s).rule.abilities||[]).filter(a=>a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].hook===hook&&(!a.if||cond(a.if,ctxOf(s)))).map(a=>[s,a])):[]}
function pApplies(s,a,c){
  const sd=districtOf(s),cd=districtOf(c);if(a.faceUp&&!c.faceUp)return false; // optional ability field: only face-up cards
  switch(a.scope||'self'){
    case 'self':return s===c;
    case 'myUnits':return c.owner===s.owner&&cd>=0;
    case 'myUnitsHere':return c.owner===s.owner&&cd===sd;
    case 'unitsHere':return cd===sd;
    case 'oppUnitsHere':return c.owner!==s.owner&&cd===sd;
    case 'othersFaction':return c!==s&&c.owner===s.owner&&cd>=0&&(!a.faction||factionsOf(c).includes(resF(a.faction,s)));
    case 'everyFaction':return cd>=0&&(!a.faction||factionsOf(c).includes(resF(a.faction,s)));
    case 'allFaction':return c!==s&&cd>=0&&(!a.faction||factionsOf(c).includes(resF(a.faction,s)));
    case 'district':return cd>=0&&cd===sd&&(!a.faction||factionsOf(c).includes(resF(a.faction,s)));
  }return false}
function persistAtk(c){const r={plus:0,dbl:0,noBonus:false,set:null};if(!G||!inPlay(c))return r;for(const [s,a,M] of modList('atk'))if(pApplies(s,a,c))M.atk(r,a);return r}
function persistVotes(c){if(!G||!inPlay(c))return 0;let v=0;for(const [s,a,M] of modList('votes'))if(pApplies(s,a,c))v+=M.votes(a);return v}
function persistEntrench(c){if(!inPlay(c))return false;return modList('entrench').some(([s,a])=>pApplies(s,a,c))}
function hasAllTypes(c){const r=def(c).rule;return !!(r&&!c.silenced&&(r.abilities||[]).some(a=>a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].hook==='allTypes'&&(!a.if||(inPlay(c)&&cond(a.if,{p:G.players[c.owner],card:c,d:districtOf(c)})))))}
async function payBuyCost(p,c){
  const abs=(def(c).rule.abilities||[]).filter(a=>a.on==='buyCost');if(!abs.length)return true;
  const x={p,card:c,d:-1,did:true,volCost:true};
  for(const ab of abs){
    if(ab.pay&&ab.pay.money&&p.money<(G.campaign?shopCost(c.id):C(c.id).cost)+ab.pay.money){log(`${p.name} can't pay the extra $${ab.pay.money} to buy ${def(c).name}.`);return false}
    if(ab.pay&&ab.pay.pop&&!canPay(p,{pop:ab.pay.pop})){log(`${p.name} can't pay ${ab.pay.pop} popularity to buy ${def(c).name}.`);return false}
    if(!(await yesno(`Buying ${esc(def(c).name)} has an additional cost: ${esc(abilityText(ab).replace(/^[^:]*: /,''))} Pay it?`)))return false;
    if(ab.pay){if(ab.pay.money)p.money-=ab.pay.money;if(ab.pay.pop)addPop(p,-ab.pay.pop)}
    x.ab=ab;for(const s of ab.do||[]){if(s.if&&!cond(s.if,x))continue;x.did=false;await runPrims(x,s);if(!x.did&&s.a!=='manual'){log(`${p.name} couldn't pay the additional cost, so ${def(c).name} isn't bought.`);return false}}
  }
  return true;
}
async function afterBuy(p,c){
  for(const ab of (def(c).rule.abilities||[]).filter(a=>a.on==='bought')){if(p.discard.includes(c)&&(ab.do||[]).length===1&&ab.do[0].a==='toZone'&&ab.do[0].tgt==='self'&&ab.do[0].zone==='discard')continue;/* printed 'Buy: Put in Discard' is already satisfied (buyDest put it there) */await runAbility(c,ab,p,-1)}
  for(const k of allInPlay().filter(k=>k.owner===p.idx&&!k.silenced))for(const ab of (def(k).rule.abilities||[]).filter(a=>a.on==='youBuy')){log(`${def(k).name} triggers: ${p.name} bought a card.`);await runAbility(k,ab,p)}
}
async function entrenchCosts(){
  for(const p of order(G.president))for(const c of allInPlay().filter(c=>c.owner===p.idx&&!c.silenced&&def(c).rule.entrenched==='cost')){
    if(!inPlay(c)||staysEntrenched(c))continue;const r=def(c).rule;
    const prev=G.actor;G.actor=p.idx;
    try{if(!(await choose(`${esc(p.name)}: pay to keep ${esc(def(c).name)} Entrenched? (${esc((r.entCost||[]).map(stepText).join(', then '))})`,[{label:'Yes',value:true,primary:true},{label:'No',value:false}],{ai:{kind:'entCost',card:c}})))continue;
      const x={p,card:c,d:districtOf(c),did:true,volCost:true,ab:{do:r.entCost}};let ok=true;
      for(const s of r.entCost||[]){x.did=false;await runPrims(x,s);if(!x.did&&s.a!=='manual'){ok=false;break}}
      if(ok){c.keep=true;log(`${p.name} pays to keep ${def(c).name} Entrenched.`)}else log(`${p.name} couldn't pay, so ${def(c).name} isn't Entrenched.`);
    }finally{G.actor=prev}
    await flushPending();
  }
}
async function cardsPhaseEnd(){
  const done=new Map(); // once each: a card that changes sides during Phase End (PEPE) does not run again for its new controller
  for(const p of order(G.president))for(const c of allInPlay().filter(c=>c.owner===p.idx&&!c.silenced&&def(c).rule.abilities.some(a=>a.on==='phaseEnd'))){
    if(!inPlay(c)||done.get(c)===(c.zgen||0))continue;done.set(c,c.zgen||0);log(`Phase End: ${p.name}'s ${def(c).name}.`);await runTrigger(c,'phaseEnd');if(G.over)return;await flushPending();if(G.over)return;render();
  }
}

// District triggers (data-driven; policies and face-up cards in the District): turnStart, electionStart, and at the end of the turn phaseEnd (the policy's own) / controllerPhaseEnd (run by the District's controller).
// Returns true if any ability ran as controllerPhaseEnd.
async function runDistrictTrigger(d,on,p){
  const D=G.districts[d];const ps=polSrc(D);let ran=false;
  const w=on==='controllerPhaseEnd'||on==='phaseEnd'?controller(d):null;const wp=w==null?null:G.players[w];
  if(on==='controllerPhaseEnd'&&!wp)return false;
  for(const s of [...(ps?[ps]:[]),...D.cards.filter(c=>c.faceUp&&!c.silenced)]){
    if(G.over)return ran;
    for(const ab of def(s).rule.abilities||[]){
      if(ab.on===on||(on==='phaseEnd'&&ab.on==='controllerPhaseEnd'&&wp)){
        if(on==='phaseEnd'&&ab.on==='phaseEnd'&&s.kind!=='policy')continue; // cards' own Phase End runs in cardsPhaseEnd
        const q=ab.on==='controllerPhaseEnd'?wp:s.kind==='policy'?(p||G.players[G.president]):G.players[s.owner];
        if(ab.on==='controllerPhaseEnd'){ran=true;G.actor=q.idx}
        if(s.kind==='policy'&&typeof polGlow==='function')polGlow(d);
        await runAbility(s,ab,q,d)}}}
  return ran}
/* ---------- compile rules into card definitions ---------- */
const entXOf=r=>r.entX||(r.ent1?1:0);
const clone=o=>JSON.parse(JSON.stringify(o));
let RULE_OVR={};
try{RULE_OVR=renameKeys(JSON.parse(localStorage.getItem(RULES_KEY)||'{}'))}catch(e){RULE_OVR={}}
const PRINTED={};Object.entries(CARDS).forEach(([k,d])=>PRINTED[k]={pop:d.pop,atk:d.atk,cost:d.cost,factions:[...d.factions]});
function ruleFor(name){return RULE_OVR[name]||DEFAULT_RULES[name]||POLICY_RULES[name]||{abilities:[]}}
function entrOpts(){const o={'':'No','always':'Always','cost':'If you pay a cost at clean up'};for(const [k,v] of Object.entries(CONDS))if(k&&k!=='did')o[k]='While: '+v.toLowerCase();o.manual='Condition checked by hand at clean up';return o}
function entrText(r){return r.entrenched==='always'?'always':r.entrenched==='cost'?'if you pay at clean up: '+(r.entCost||[]).map(stepText).join(', then '):r.entrenched==='manual'?'condition checked by hand':typeof r.entrenched==='object'||CONDS[r.entrenched]?'while '+condLabel(r.entrenched).toLowerCase():r.entrenched}
function normSteps(list){(list||[]).forEach(s=>{
  if(s.a==='purgeSelf'){delete s.a;s.a='purge';s.tgt='self'}
  if(s.a==='purge'){s.a='toZone';s.zone='purge';s.tgt=s.tgt||{kind:'card',where:'any',owner:'any'}}
  if(s.a==='kill'){s.a='toZone';s.zone='discard';s.tgt=typeof s.tgt==='string'?s.tgt:{kind:'unit',...(s.tgt||{where:'any',owner:'any'}),kind:'unit'}}
  if(s.a==='playSelf'){s.a='play';s.tgt='self';s.where='choose'}
  if(s.a==='playFromHand'){s.a='play';s.tgt={kind:'card',where:'any',owner:'me',zones:['hand']};s.where='choose'}
  if(s.a==='playTop'){const w=s.who||'me';s.a='play';s.tgt={kind:'card',where:'any',owner:w==='me'?'me':w==='opponents'?'opp':'any',zones:['top']};if(w==='each'||w==='opponents')s.each=true;if(w==='opponents')s.tgt.owner='opp';s.where=s.where||'choose';s.ctl=s.ctl||'owner';delete s.who}
  if((s.a==='votes'||s.a==='atk')&&(s.on||'self')==='self'){s.on='target';s.tgt='self'}
  (s.options||[]).forEach(o=>normSteps(o.do));['A','B','C'].forEach(k=>s[k]&&normSteps(s[k]));if(s.do)normSteps(s.do);
});return list}
const OLD_TRIG={enter:{to:['play'],activate:true},discard:{to:['discard'],notCleanup:true},purge:{to:['purge']},discardOrPurge:{to:['discard','purge'],notCleanup:true},killed:{to:['discard'],from:['play'],notCleanup:true},anyDiscard:{to:['discard']}};
function normRule(r){if(r.entCost)normSteps(r.entCost);if((r.abilities||[]).some(a=>a.on==='persistent'&&LEGACY_MODS[a.mod]))r.abilities=r.abilities.flatMap(a=>a.on==='persistent'&&LEGACY_MODS[a.mod]?LEGACY_MODS[a.mod](a).map(b=>a.if?{...b,if:a.if}:b):[a]);(r.abilities||[]).forEach(a=>{if(a.on==='youBuy'){a.on='whenever';a.event='bought';a.scope='mine'}if(a.on==='whenever'&&a.event==='targeted'&&a.scope==='self'){a.on='targeted';delete a.event;delete a.scope;delete a.notSelf}if(OLD_TRIG[a.on]){Object.assign(a,clone(OLD_TRIG[a.on]));a.on='zone'}normSteps(a.do)});return r}
const ZKEYS={play:'In play',hand:'Hand',top:'Top of deck',deck:'Deck',classified:'Classified',discard:'Discard',purge:'Purge pile',shop:'Shop'};
function zoneKey(c){if(!G)return null;if(G.limbo&&G.limbo.includes(c))return 'shop';if(inPlay(c))return 'play';const o=G.players[c.owner];if(!o)return null;if(o.hand.includes(c))return 'hand';if(o.classified.includes(c))return 'classified';if(o.discard.includes(c))return 'discard';if(o.purged.includes(c))return 'purge';if(o.deck.includes(c))return o.deck[o.deck.length-1]===c?'top':'deck';return null}
// Colin: moving a card to another District counts as it entering that District ("When this enters a District" triggers).
function movedInPlay(c){c.__from='play';zoneMoved(c,'play');votesEntered(c)}
function zoneMoved(c,to){
  const from=c.__from;const sil=c.__sil;delete c.__from;delete c.__sil;if(c.__new)delete c.__new;else fxNote(c,from,to); // (a created card was in no zone before)
  if(to==='classified'&&from==='play'&&c.revR===G.round)log(`${def(c).name} was already revealed this turn, so it can't be revealed again until next turn.`);
  if(sil)return;
  for(const ab of (def(c).rule.abilities||[]).filter(a=>a.on==='zone')){
    const tos=ab.to||[];if(!(tos.includes(to)||(to==='top'&&tos.includes('deck'))))continue;
    const fr=ab.from||[];if(fr.length&&!(fr.includes(from)||(from==='top'&&fr.includes('deck'))))continue;
    if(ab.notCleanup&&from==='play'&&G.phase==='Clean up')continue;
    if(ab.onlyCleanup&&G.phase!=='Clean up')continue;
    if(ab.byEffect&&from==='hand'&&G.phase==='Clean up'&&!G.abDepth)continue; // byEffect: the Clean up discard from hand is not a card effect
    if(from===to&&to!=='play')continue;
    if(ab.notMove&&from==='play')continue; // "When played": not when it moves between Districts
    const reps=to==='discard'?1+discardDoublers(c.owner):1;
    for(let k=0;k<reps;k++)G.pending.push({c,first:ab.first,fn:c=>{if(k)log(`Copied trigger: ${def(c).name}.`);return ab.activate?entryActivate(c,ab):runAbility(c,ab,G.players[c.owner])}});
  }
}
// "When this enters a District, Activate:" is a real Activate (owner's ruling): it happens by itself on entering (played or moved), counts as activating the card
// (the 'activated' event, c.acts) and is silenced with it, but has no button and leaves the card's other Activates unused (c.activated stays as it was).
const entryActs=c=>def(c).entryActs||[];
async function entryActivate(c,ab){if(!inPlay(c)||c.silenced)return;const p=G.players[c.owner];c.acts=(c.acts||0)+1;log(`${p.name}'s ${def(c).name} activates as it enters ${G.districts[districtOf(c)].name}.`);fireEvent('activated',{card:c,by:p.idx});await runAbility(c,ab,p)}
function compileCard(id){
  const d=CARDS[id];const r=normRule(clone(ruleFor(d.name)));r.abilities=r.abilities||[];d.rule=r;
  const st=r.stats||{};const pr=PRINTED[id];
  d.pop=st.pop!=null?st.pop:pr.pop;d.atk=st.atk!==undefined?st.atk:pr.atk;d.cost=st.cost!==undefined?st.cost:pr.cost;d.factions=st.factions||pr.factions;
  d.votes=r.votes||0;
  d.entrenched=r.entrenched==='always'?()=>true:(r.entrenched&&r.entrenched!=='did'&&r.entrenched!=='cost'&&r.entrenched!=='manual'&&(typeof r.entrenched==='object'||CONDS[r.entrenched]))?(c=>cond(r.entrenched,{p:G.players[c.owner],card:c,d:districtOf(c)})):null;
  d.atkFn=r.atkPlus==='purged'?c=>G.players[c.owner].purged.length:r.atkPlus==='discard'?c=>G.players[c.owner].discard.length:r.atkPlus==='votes'?c=>(typeof d.atk==='number'?d.atk:0)+votesOn(c)-Math.min(c.campVotes||0,Math.max(0,c.votes)):null;
  const acts=r.abilities.filter(a=>a.on==='activate');
  d.acts=acts;d.entryActs=r.abilities.filter(a=>a.on==='zone'&&a.activate);
  // Several Activate abilities: each may be used once per turn (c.usedAct), unless a rule says only one (ability.exclusive).
  d.act=acts.length?async x=>{let ab=acts[0],ix=0;const c=x.card;const pk=c&&c.__actPick;if(c)c.__actPick=null;
    const free=acts.map((a,i)=>i).filter(i=>!(c&&c.usedAct&&c.usedAct[i]));const cand=(free.length?free:acts.map((a,i)=>i)).filter(i=>canPay(x.p,acts[i].pay)&&actOpen(c,acts[i],x.p));
    if(!cand.length||(acts.length>1&&pk!=null&&acts[pk]&&!canPay(x.p,acts[pk].pay))){log(`${x.p.name} can't ${cand.length?'pay for':'use'} ${d.name}'s Activate.`);return false}   // R2: a failed attempt does not use the card up
    // R10: several Activates and the card was not activated through one of its own buttons (played from discard/purge/deck/Classified, copied, ...): the player CHOOSES which one (no default). Only one legal Activate: no question.
    const legal=cand.filter(i=>!acts[i].if||cond(acts[i].if,{p:x.p,card:c,d:x.d}));const L=legal.length?legal:cand;
    const win=x.p.ai?L.find(i=>winsGame(acts[i])&&actOpen(c,acts[i],x.p)):null; // a bot never passes up a win
    if(acts.length>1&&pk!=null&&acts[pk])ix=pk;else if(win!=null)ix=win;else if(L.length>1){const o=L.map(i=>({label:esc(abilityText(acts[i])),value:i}));ix=await choose(`${esc(d.name)}: which Activate?`,o,{ai:{kind:'activateWhich',card:c,acts:L.map(i=>acts[i])}})}else ix=L[0];
    ab=acts[ix];if(c&&!x.copy){c.usedAct=c.usedAct||{};c.usedAct[ix]=true;if(ab.exclusive)c.exclUsed=true}
    await runAbility(c,ab,x.p,x.d,{...(x.undo&&!(ab.must&&(ab.must==='always'||cond(ab.must,{p:x.p,card:c,d:x.d})))?{undo:x.undo}:{}),...(x.req?{req:true}:{}),...(x.copy?{copy:true}:{})})}:null;
  d.onDiscard=null;d.onPurge=null;d.onEnter=false;
  d.status=ruleStatus(r);
  d.auto=describeRule(r);
}
function compileAll(){Object.keys(CARDS).forEach(compileCard);compilePolicies()}
function hasManual(steps){return (steps||[]).some(s=>s.a==='manual'||hasManual(s.do)||(s.options||[]).some(o=>hasManual(o.do))||['A','B','C'].some(k=>s[k]&&hasManual(s[k])))}
function ruleStatus(r){
  const ab=r.abilities||[];const notes=ab.filter(a=>a.on==='note').length;const man=ab.filter(a=>a.on!=='note'&&hasManual(a.do)).length;const run=ab.filter(a=>a.on!=='note'&&!hasManual(a.do)).length;
  const extra=(r.entrenched==='manual'||hasManual(r.entCost))?1:0;
  if(!notes&&!man&&!extra)return 'auto';
  if(run||r.votes||r.atkPlus||(r.entrenched&&r.entrenched!=='manual'))return 'partial';
  return 'manual';
}

/* ---------- plain-English description ---------- */
function tgtText(t){if(t==='self')return 'this card';if(t==='source')return 'the card that targeted it';if(t==='last')return 'that card';if(!t)return 'target card';
  const k=t.kind==='unit'?'unit':'card';let s='target '+(t.hasVotes?'voted ':'')+(t.nonUnit?'non-unit ':'')+(t.notFaction?'non-'+t.notFaction+' ':'')+(t.faction?facL(t.faction)+' ':'')+(t.notSelf?'other ':'')+(t.notLast?'different ':'')+k;
  if(t.owner==='me')s+=' you control';if(t.owner==='opp')s+=' an opponent controls';if(t.owner==='president')s+=' the President controls';if(t.owner==='lastOwner')s+=" that card's controller controls";
  if(t.costMax!=null&&t.costMin!=null)s+=` that costs $${t.costMin}-$${t.costMax}`;else if(t.costMax!=null)s+=` that costs $${t.costMax} or less`;else if(t.costMin!=null)s+=` that costs $${t.costMin} or more`;if(t.where==='here')s+=' here';if(t.where==='other')s+=' in another District';if(t.weaker)s+=' with less Attack';
  const zs=zonesOf(t);if(!(zs.length===1&&zs[0]==='play'))s+=' in '+zs.map(z=>TZONES[z].toLowerCase()).join(' / ');return s}
function massText(t,dflt){if(!t||typeof t!=='object')return dflt;const zs=zonesOf(t);
  return (t.faction?facL(t.faction)+' ':'')+(t.notFaction?'non-'+facL(t.notFaction)+' ':'')+(t.notSelf?'other ':'')+(t.kind==='unit'?'units':'cards')+({me:' you control',opp:' opponents control',president:' the President controls'}[t.owner]||'')+(t.where==='here'?' here':t.where==='other'?' in other Districts':'')+' in '+zs.map(z=>({play:'play',hand:'hand',top:'top of deck',deck:'deck',classified:'Classified',discard:'discard',purge:'purge pile',shop:'shop'})[z]).join(' / ')}
function nText(n){return typeof n==='number'?String(n):n&&typeof n==='object'?`X (${exprText(n)})`:typeof n==='string'&&n.startsWith('count:')?`X (${countAmtLabel(n)})`:NUM_SPECIAL[n]?`X (${NUM_SPECIAL[n]})`:String(n)}
function whoText(w){return ({me:'you',choose:'a player you choose',choose1v1:'a player you choose (you, in 1v1)',each:'each player',opponents:'each opponent',lastOwner:"that card's controller",evBy:'that player',mostVP:'each player with the most VP',leastVP:'each player with the least VP',nonCtl:'each player who does not control this District'})[w||'me']}
function stepText(s){
  let t;const n=nText(s.n);
  switch(s.a){
    case 'money':t=`${whoText(s.who)} gain $${n}`;break;
    case 'pop':t=`${whoText(s.who)} ${typeof s.n==='number'&&s.n<0?'lose '+(-s.n):'gain '+n} popularity`;break;
    case 'draw':t=`${whoText(s.who)} draw ${n}`;break;
    case 'votes':t=`${({self:'this card',target:tgtText(s.tgt),allHere:'every '+(s.faction?s.faction+' ':'')+'card here',bank:'you'})[s.on||'self']} gain${s.on==='bank'?'':'s'} +${n} vote${n==='1'?'':'s'}${s.on==='bank'?' (placed on your cards in play)':''}`;break;
    case 'atk':t=`${({self:'this card',target:tgtText(s.tgt),myUnits:'your units',myUnitsHere:'your units here',district:'all units in a District you choose',lastD:'all units in that District',allHere:'all units here'})[s.on||'self']}${s.faction?' ('+s.faction+' only)':''} ${typeof s.n==='number'&&s.n<0?s.n:'+'+n} Attack`;break;
    case 'manipulate':t=`Manipulate ${n}`;break;
    case 'corp':t=`create ${n==='1'?'a corporation':n+' corporations'} ${({here:'here',choose:'in a District you choose',each:'in each District'})[s.where||'here']}`;break;
    case 'playAI':t=`${whoText(s.who)} play${s.who==='me'||!s.who?'':'s'} ${s.n!=null?nText(s.n)+' AI':'an AI'}`;break;
    case 'kill':t=`kill ${tgtText(s.tgt)}`;break;
    case 'playTop':t=`play the top card of ${s.who&&s.who!=='me'?whoText(s.who)+"'s deck":'your deck'} here${s.ctl==='you'&&s.who!=='me'?' under your control':''}`;break;
    case 'play':t=`play ${s.n&&s.n!==1?(s.n===99?'any number of ':s.n+' × '):''}${tgtText(s.tgt||'self')}${s.each?' (once for each player)':''} ${s.where==='here'?'here':'into a District you choose'}${s.needCorp?' that has a corporation':''}${s.ctl==='you'||s.ctl==='mine'?' under your control':''}`;break;
    case 'purge':t=`purge ${tgtText(s.tgt)}`;break;
    case 'cant':t=`${tgtText(s.tgt||'self')}: ${CANTS[s.cant||'targetOpp'].toLowerCase()}${s.dur==='perm'?' while in play':' until end of turn'}`;break;
    case 'toZone':t=(s.each?'each player: ':'')+(s.zone==='deck'?`shuffle ${tgtText(s.tgt)} into its controller's deck`:s.zone==='purge'?`purge ${tgtText(s.tgt)}`:s.zone==='discard'&&s.tgt&&s.tgt.kind==='unit'&&zonesOf(s.tgt).every(z=>z==='play')?`kill ${tgtText(s.tgt)}`:`put ${tgtText(s.tgt)} into ${s.to==='activator'?'your '+(ZONE_TO[s.zone]||s.zone).replace(/^(Controller's|Top of controller's) ?/,m=>m[0]==='T'?'top of ':'').replace(/ \(.*\)$/,''):(ZONE_TO[s.zone]||s.zone).replace(/ \(.*\)$/,'')}`);break;
    case 'move':t=`move ${tgtText(s.tgt)} to another District`;break;
    case 'silence':t=`${tgtText(s.tgt)} loses all abilities until end of turn`;break;
    case 'removeVote':t=s.all?'remove all votes from every card here':`remove ${n} vote(s) from ${tgtText(s.tgt)}`;break;
    case 'chooseOne':t=`choose ${s.n>1?s.n===2?'two':s.n:'one'}: `+(s.options||[]).map(o=>`[${o.label}: ${(o.do||[]).map(stepText).join(', ')}]`).join(' or ');break;
    case 'forEachDistrict':t=`for each District: ${(s.do||[]).map(stepText).join(', then ')||'nothing'}`;break;
    case 'inThatD':t=`in that District: ${(s.do||[]).map(stepText).join(', then ')||'nothing'}`;break;
    case 'pickDistrict':t='choose a District';break;
    case 'byDistrict':t='by District: '+['A','B','C'].map(k=>`${k}: ${(s[k]||[]).map(stepText).join(', ')||'nothing'}`).join('; ');break;
    case 'skipDiscard':t=`${whoText(s.who)} may skip discarding next clean up`;break;
    case 'corpChoice':t=`${whoText(s.who)} choose what resources corporations give until end of turn`;break;
    case 'entrench':t=`${tgtText(s.tgt||'self')} is Entrenched for ${n} turn(s)`;break;
    case 'unentrench':t=`${tgtText(s.tgt)} loses Entrenched`;break;
    case 'untap':t=`${tgtText(s.tgt)} can be activated again`;break;
    case 'copyCard':t=`put a copy of ${tgtText(s.tgt)} in your discard`;break;
    case 'moveVotes':t=`move ${n} vote(s) from ${tgtText(s.tgt)} to this card`;break;
    case 'target':t=tgtText(s.tgt);break;
    case 'shuffleIn':t=`shuffle ${tgtText(s.tgt)} into its controller's deck${s.addAI?', and an AI into that deck':''}`;break;
    case 'search':t=`search ${massText(s.tgt,'your deck and discard')} for ${s.n===99?'any number of cards':(nText(s.n??1)+' card'+((s.n??1)===1?'':'s'))}${s.min?` (at least ${s.min})`:''} and put them into ${(ZONE_TO[s.zone||'hand']||'').replace(/ \(.*\)$/,'').toLowerCase()}`;break;
    case 'massZone':t=`put all ${massText(s.tgt,'cards in play')}${s.pickD?' in a District you choose':''} into ${(ZONE_TO[s.zone||'hand']||'').replace(/ \(.*\)$/,'').toLowerCase()}`;break;
    case 'shopPile':t=`put ${nText(s.n)} card(s) from the $${s.cost||1}${+s.cost>=3?"+":""} shop pile into your discard`;break;
    case 'playShopTop':t='play the top card of any shop deck';break;
    case 'nameCard':t='name a card';break;
    case 'revealTop':t='reveal the top card of your deck';break;
    case 'reveal':t=`reveal ${tgtText(s.tgt)}${s.to==='me'?' to you':''}${s.until==='turn'?' until end of turn':''}`;break;
    case 'moveUnitOrCorp':t='move target unit or corporation you control to another District';break;
    case 'moveCorp':t=`move target ${s.owner==='me'?'corporation you control':s.owner==='opp'?"opponent's corporation":s.owner==='president'?"corporation the President controls":'corporation'}${s.where==='here'?' here':''} to another District`;break;
    case 'multiMove':t=`move up to ${nText(s.n)} target cards and/or corporations`;break;
    case 'noTargetUnits':t="until end of turn, units can't be targeted";break;
    case 'destroyCorp':t=`destroy ${({any:'target',me:'target',opp:'target'})[s.owner||'any']} ${s.owner==='me'?'corporation you control':s.owner==='opp'?"opponent's corporation":'corporation'}${s.where==='here'?' here':''}`;break;
    case 'control':t=`take control of ${tgtText(s.tgt)} ${s.until==='leaves'?'':'until end of turn'}`.trim();break;
    case 'giveControl':t=`the player who controls this District gains control of ${tgtText(s.tgt||'self')}`;break;
    case 'stealCorp':t=`take control of an opponent's corporation${s.where==='here'?' here':''}`;break;
    case 'trigAct':t=s.copy?`${s.byOwner?'its controller copies':'copy'} ${s.all?'all the Activates':'the Activate'} of ${tgtText(s.tgt)}${s.byOwner?'':' (even if it was already activated)'}`:`activate ${tgtText(s.tgt)}${s.reuse?' (even if already activated)':''}`;break;
    case 'trigPE':t=s.copy?`${s.byOwner?'its controller copies':'copy'} the Phase End of ${tgtText(s.tgt)}`:`trigger the Phase End abilities of ${tgtText(s.tgt)}${s.reuse?' (even if already triggered)':''}`;break;
    case 'gainFaction':t=`${tgtText(s.tgt||'self')} gains ${s.gfac==='choose'?'the faction type of your choice':'the '+(s.gfac||'Fascist')+' faction type'}${s.dur==='perm'?' while in play':' until end of turn'}${s.asPlayed?' (chosen before it is played)':''}`;break;
    case 'manual':t=`(by hand) ${(s.text||'').replace(/\.$/,'')}`;break;
    case 'playFromHand':t=s.n===99?'play any number of cards from your hand':`play ${n} card${n==='1'?'':'s'} from your hand`;break;
    default:{const D=actionDef(s.a);t=PRIM[s.a]&&PRIM[s.a].text?PRIM[s.a].text(s):(D?D.label:s.a)+(s.n!=null?' '+n:'')}
  }
  if(s.if)t=`if ${condLabel(s.if).toLowerCase()}, ${t}`;if(s.may)t=`you may ${t}`;
  return t;
}
function abilityText(a){
  if(a.on==='note')return a.text||'';
  if(a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].steps)return persistText(a);
  if(a.on==='persistent'){const t0=persistText(a);return (a.scope||'self')==='self'?t0.replace(' have ',' has ').replace(' get ',' gets ').replace(' are ',' is '):t0}
  const t=abilityText2(a);
  if(a.on==='activate'&&a.must)return (a.must==='always'?'You must activate this. ':`If ${(condLabel(a.must)||a.must).replace(/^If /,'').toLowerCase()}, you must activate this. `)+t;
  return t;
}
const MUST_OPTS=()=>({'':'No (optional)',always:'Always',...Object.fromEntries(Object.entries(CONDS).filter(([k])=>k&&k!=='did'))});
async function forcedActivations(p){
  for(const c of allInPlay().filter(c=>c.owner===p.idx&&c.faceUp&&!c.silenced&&!c.activated&&def(c).act&&actPayable(c,p))){
    const ab=(def(c).rule.abilities||[]).find(a=>a.on==='activate'&&a.must);if(!ab||!inPlay(c)||c.activated)continue;
    const x={p,card:c,d:districtOf(c)};if(ab.must!=='always'&&!cond(ab.must,x))continue;
    c.activated=true;c.acts=(c.acts||0)+1;log(`${p.name} must activate ${def(c).name}.`);fireEvent('activated',{card:c,by:p.idx});await def(c).act({p,card:c,d:districtOf(c)});await flushPending();render();if(G.over)return}
}
function persistText(a){const M=MODS[a.mod];const who=(PSCOPE[a.scope||'self']||'').toLowerCase().replace('of a faction',a.faction?a.faction:'');
  if(!M)return `Persistent: ${a.mod||'?'}`;const t=M.text(a,who).replace(/\.$/,'');return t+(a.if?` while ${condLabel(a.if).toLowerCase()}`:'')+'.'}
function abilityText2(a){
  if(a.on==='replace'&&a.event==='moved')return `Whenever a card changes zones due to a card effect you control, after it arrives, you may ${a.cost&&a.cost.pop?`pay ${a.cost.pop} popularity to `:''}move it to another zone. Its current controller keeps it.`;
  if(a.on==='replace'){const m=a.match||{};const t=[];if(a.may)t.push('you may');if(a.cost&&a.cost.pop)t.push(`pay ${a.cost.pop} popularity`);if(a.restrict==='self')t.push('all targets must target this card if possible');
    const st=(a.do||[]).map(stepText).join(', then ');if(st)t.push(st);const rd=a.redirect;if(rd&&rd.card==='last')t.push('carry on with that card'+(rd.to?` (${RZONES[rd.to]||rd.to})`:''));else if(rd&&rd.to)t.push(rd.to==='choose'?'put it in a zone you choose':`put it in ${RZONES[rd.to]||rd.to}`);if(a.cancel)t.push('it does not happen');
    return `Replacement effect: if ${REPLACE_EVENTS[a.event]||a.event}${m.by==='opp'?' (caused by an opponent)':m.by==='me'?' (caused by you)':''}${m.self?' (this card)':''}${m.of==='notBy'?" (not the causer's card)":''}${a.if?' while '+condLabel(a.if).toLowerCase():''}, instead: ${t.join(', then ')||'nothing'}.`}
  if(a.on==='zone'){const z=l=>l.map(k=>ZKEYS[k].toLowerCase()).join(' or ');if(a.onlyCleanup)return `When this is put into ${z(a.to||[])} at Clean up${a.if?' if '+condLabel(a.if).toLowerCase():''}: ${(a.do||[]).map(stepText).join(', then ')||'nothing'}.`;const k=JSON.stringify([a.to,a.from]);const h=k===JSON.stringify([['discard'],['play']])?'When this is killed (put into discard from play)':`When this is put into ${z(a.to||[])||'a zone'}${a.from&&a.from.length?' from '+z(a.from):''}`;return `${a.activate?'When this enters a District, Activate':h}${a.notCleanup?' (not at clean up)':''}${a.if?' if '+condLabel(a.if).toLowerCase():''}: ${(a.do||[]).map(stepText).join(', then ')||'nothing'}.`}
  if(a.on==='whenever'){let h=`Whenever ${(EVENTS[a.event]||'something happens').toLowerCase().replace(/^a /,'a ')}${a.faction?' ('+a.faction+')':''} ${a.scope&&a.scope!=='any'?'— '+(a.event==='playerTargeted'&&a.scope==='oppMine'?'by an opponent, to you':EV_SCOPE[a.scope].toLowerCase()):''}`;return `${a.outsideElection?'Outside the Election: ':''}${h.trim()}${a.once?' (once per turn)':''}: ${(a.do||[]).map(stepText).join(', then ')||'nothing'}.`}
  let h=TRIGGERS[a.on];if(a.on==='zoneAct')h=`Activate (while in your ${(a.zones||['discard']).map(z=>ZKEYS[z].toLowerCase()).join(' or ')}, once per turn)`;if(a.on==='targeted'&&a.by==='opp')h='When this card is targeted by an opponent';if(a.once)h+=' (once per turn)';if(a.pay)h+=` (pay ${a.pay.money?'$'+a.pay.money:a.pay.pop+' popularity'})`;if(a.if)h+=` if ${condLabel(a.if).toLowerCase()}`;
  return `${h}: ${(a.do||[]).map(stepText).join(', then ')||'nothing'}.`;
}
// Categories (PRIM/KEYWORDS registry) of everything a card's abilities do: cardCategories('hoa') -> ['resource','zone',...]; cardTags gives the finer ai.tags.
function stepsOf(list,out=[]){for(const s of list||[]){out.push(s);stepsOf(s.do,out);(s.options||[]).forEach(o=>stepsOf(o.do,out));['A','B','C'].forEach(k=>stepsOf(s[k],out))}return out}
function cardSteps(id){const r=CARDS[id]&&CARDS[id].rule;return r?stepsOf([...(r.abilities||[]).flatMap(a=>a.do||[]),...(r.entCost||[])]).flatMap(s=>resolveStep(s)):[]}
function cardCategories(id){const have=new Set(cardSteps(id).map(s=>PRIM[s.a]&&PRIM[s.a].cat).filter(Boolean));return Object.keys(CATS).filter(c=>have.has(c))}
/* ---------- AI metadata readers (ai.js and rl.js use these; no card or action names anywhere) ----------
   PRIM.x.ai = {w: value of one use (number or fn(step)), harm: 1 when it hurts the card/player it picks (number or fn(step)),
   tags: fine tags, make: synergy tags the step causes}. A primitive without a field gets the default of its category (CAT_AI). */
const CAT_AI={target:{w:0},zone:{w:1.5},resource:{w:0.8},stat:{w:0.8},status:{w:0.8},control:{w:2.5,harm:1},create:{w:1.5},info:{w:0.3},flow:{w:0},game:{w:0.5}};
function aiOf(r,k,d){const P=r&&PRIM[r.a];if(!P)return d;let v=P.ai&&P.ai[k];if(v===undefined)v=CAT_AI[P.cat]&&CAT_AI[P.cat][k];if(v===undefined)return d;return typeof v==='function'?v(r):v}
// A rule step (old action name, keyword or primitive) as its primitive steps with their AI metadata.
function stepAI(s){return resolveStep(s).map(r=>({r,w:+aiOf(r,'w',0.4)||0,harm:+aiOf(r,'harm',0)||0,make:aiOf(r,'make',[]),tags:aiOf(r,'tags',[]),suicide:!!(PRIM[r.a]&&PRIM[r.a].ai&&PRIM[r.a].ai.suicide)}))}
// A step that hurts a card it targets (silence, kill, purge, move, control...), chosen before it resolves.
function harmTarget(r){const P=PRIM[r.a];return !!(P&&(+aiOf(r,'harm',0)||r.a==='target')&&r.tgt&&typeof r.tgt==='object'&&!r.tgt.auto&&!r.each&&!r.eachOwner&&(!P.pre||P.pre(r)))}
// Descriptor for the prompts a step opens (read by aiChoose/aiPickCard/aiPickDistrict).
function aiDesc(x,what){const r=x&&x.prim;return {kind:'target',prim:r&&r.a,harm:r?(+aiOf(r,'harm',0)||0):0,verb:r&&r.a==='moveZone'?r.to||null:null,what}}
// Trigger and event metadata. f: how strongly an ability with this trigger counts; flat: a persistent effect is worth a little by itself; make/pay: synergy tags.
const TRIG_AI={activate:{f:1,make:['act'],act:1},phaseEnd:{f:1},zone:{f:0.45,passive:1},whenever:{f:1.3,passive:1},persistent:{f:1,flat:1,passive:1},replace:{f:1,flat:1,passive:1},targeted:{f:0.3},bought:{f:0.5},buyCost:{f:-0.5},zoneAct:{f:0.8},note:{f:0}};
const TRIG_AI_DEFAULT=0.6;
const EVENT_AI={gainVotes:{pay:['votes']},entersVotes:{pay:['votes']},purged:{pay:['purge']},killed:{pay:['kill']},killOrPurge:{pay:['purge','kill']},corpCreated:{pay:['corp']},corpSold:{pay:['corp']},corpDestroyed:{pay:['corp']},classifiedPlayed:{pay:['cls']},gainMoney:{pay:['money']},activated:{pay:['act']},played:{pay:['play']},unitPlayed:{pay:['play']},bought:{pay:['buy']}};
// An old condition/amount spelling or expression as an expression object (for the AI's probability estimates).
function toExpr(k){if(typeof k!=='string')return k;if(k.startsWith('count:')){const q=parseCount(k);return {cmp:[countExpr(q),q.cmp,q.n]}}
  const pf=condPrefix(k);if(pf)return pf.e;const a=COND_ALIASES[k];return a?a.e:null}
const FAC_KEYS=new Set(['faction','notFaction','gfac','allFaction','fac']);
// Factions a card's rule refers to (keys named by the faction parameter types of PRIM/MODS, plus faction filters inside expressions).
function ruleFactions(id){const out=new Set();const add=v=>{if(typeof v==='string'&&FACTIONS.includes(v)&&v)out.add(v)};
  const walk=(o,d)=>{if(d>8||o==null)return;if(typeof o==='string'){const e=toExpr(o);if(e&&typeof e==='object')walk(e,d+1);return}if(Array.isArray(o)){o.forEach(v=>walk(v,d+1));return}if(typeof o!=='object')return;
    for(const k in o){if(FAC_KEYS.has(k))add(o[k]);else walk(o[k],d+1)}if(o.do){}};
  const r=CARDS[id]&&CARDS[id].rule;if(!r)return out;
  for(const a of r.abilities||[]){FAC_KEYS.forEach(k=>add(a[k]));walk(a.if,0);walk(a.match,0);
    for(const s of stepsOf(a.do)){walk(s,0);for(const rs of resolveStep(s))walk(rs,0)}}
  for(const s of stepsOf(r.entCost||[]))walk(s,0);return out}
// Synergy tags: what a card makes (its steps' make tags, an Activate) and what it pays off (the events it triggers from).
function cardSynergy(id){const r=CARDS[id]&&CARDS[id].rule;const make=new Set(),pay=new Set();if(!r)return {make,pay};
  for(const a of r.abilities||[]){const t=TRIG_AI[a.on];(t&&t.make||[]).forEach(k=>make.add(k));if(a.on==='whenever')((EVENT_AI[a.event]||{}).pay||[]).forEach(k=>pay.add(k));
    for(const s of stepsOf(a.do))for(const q of stepAI(s)){q.make.forEach(k=>make.add(k));if(q.r.tgt&&typeof q.r.tgt==='object'&&zonesOf(q.r.tgt).includes('classified'))make.add('cls')}}
  if(pay.has('cls'))make.delete('cls');return {make,pay}}
function cardTags(id){const r=CARDS[id]&&CARDS[id].rule;const t=new Set(cardSteps(id).flatMap(s=>aiOf(s,'tags',[])));
  for(const a of (r&&r.abilities)||[])if(a.on==='persistent'&&MODS[a.mod]&&MODS[a.mod].ai)(MODS[a.mod].ai.tags||[]).forEach(k=>t.add(k));
  const sy=cardSynergy(id);sy.make.forEach(k=>t.add('make:'+k));sy.pay.forEach(k=>t.add('pay:'+k));return [...t]}
function describeRule(r){
  const out=[];
  if(r.votes)out.push(`Has ${r.votes} vote${r.votes>1?'s':''}${r.votesIf?' if '+condLabel(r.votesIf).toLowerCase():''}.`);
  if(r.atkPlus)out.push(ATKPLUS[r.atkPlus]+'.');
  (r.abilities||[]).forEach(a=>out.push(abilityText(a)));
  if(r.entrenched)out.push('Entrenched: '+entrText(r)+'.');
  if(entXOf(r))out.push(`Entrenched ${entXOf(r)} (stays through ${entXOf(r)} clean up${entXOf(r)>1?'s':''} after it is played).`);
  return out.join(' ');
}
function staticVotes(c){if(c.vSpent)return 0;const r=def(c).rule;const pv=persistVotes(c);if(!r.votes)return pv;if(r.votesIf&&!cond(r.votesIf,{p:G.players[c.owner],card:c,d:districtOf(c)}))return pv;return r.votes+pv}

/* ============================================================
   CARD EDITOR
   ============================================================ */
const ED={name:null,q:'',filter:'',reg:[],kind:'cards'};
const isPolName=n=>POLICY_DATA.some(p=>p.name===n);
const STATUS_LBL={auto:'Runs automatically',partial:'Partly by hand',manual:'By hand'};
const STATUS_COL={auto:'#3fc46c',partial:'#e0b83a',manual:'#a59cb3'};
function openEditor(name){if(name)ED.kind=isPolName(name)?'policies':'cards';ED.name=name||ED.name||Object.values(CARDS)[0].name;$('#editor').hidden=false;edRender()}
function closeEditor(){$('#editor').hidden=true;if(G)render()}
function edCards(){return Object.values(CARDS).filter(d=>d.name!=='Card Back'&&!d.retired).sort((a,b)=>a.name.localeCompare(b.name))}
function edList(){
  const cnt=s=>edCards().filter(d=>d.status===s).length;
  const kind=`<select onchange="ED.kind=this.value;ED.name=this.value==='policies'?POLICY_DATA[0].name:edCards()[0].name;ED.filter='';edRender();$('#edList').innerHTML=edList();edRenderList()"><option value="cards" ${ED.kind==='cards'?'selected':''}>Cards</option><option value="policies" ${ED.kind==='policies'?'selected':''}>Policies (${POLICY_DATA.length})</option></select>`;
  if(ED.kind==='policies')return `<div class="edl-top"><input id="edq" type="search" placeholder="Search policies" value="${esc(ED.q)}" oninput="ED.q=this.value;edRenderList()">${kind}</div>${edNoteBar()}<div id="edItems"></div>`;
  return `<div class="edl-top">${kind}<input id="edq" type="search" placeholder="Search cards or text" value="${esc(ED.q)}" oninput="ED.q=this.value;edRenderList()">
    <select onchange="ED.filter=this.value;edRenderList()"><option value="">All cards (${edCards().length})</option>${Object.keys(STATUS_LBL).map(s=>`<option value="${s}" ${ED.filter===s?'selected':''}>${STATUS_LBL[s]} (${cnt(s)})</option>`).join('')}</select></div>${edNoteBar()}<div id="edItems"></div>`;
}
function edItems(){
  const q=ED.q.toLowerCase();
  if(ED.kind==='policies')return POLICY_DATA.filter(p=>(!q||p.name.toLowerCase().includes(q)||p.text.toLowerCase().includes(q))&&(!ED.onlyNotes||CARD_NOTES[p.name])).map(p=>`<button class="edl-it ${p.name===ED.name?'on':''}" onclick="ED.name=${esc(JSON.stringify(p.name))};ED.scrollTo=ED.name;edRender()"><span class="dot" style="background:${PFAC[p.f].bg}"></span>${esc(p.name)}${edMark(p.name)}${RULE_OVR[p.name]?' <span class="edited">edited</span>':''}</button>`).join('')||'<p class="muted">No policies match.</p>';
  const cs=edCards().filter(d=>(!q||d.name.toLowerCase().includes(q)||(CARD_TEXT[d.name]||'').toLowerCase().includes(q))&&(!ED.filter||d.status===ED.filter)&&(!ED.onlyNotes||CARD_NOTES[d.name]));
  return `${cs.map(d=>`<button class="edl-it ${d.name===ED.name?'on':''}" onclick="ED.name=${esc(JSON.stringify(d.name))};ED.scrollTo=ED.name;edRender()"><span class="dot" style="background:${STATUS_COL[d.status]}" title="${STATUS_LBL[d.status]}"></span>${esc(d.name)}${edMark(d.name)}${RULE_OVR[d.name]?' <span class="edited">edited</span>':''}</button>`).join('')||'<p class="muted">No cards match.</p>'}`;
}
function edRenderList(){const it=$('#edItems');if(it)it.innerHTML=edItems()}
function reg(o){ED.reg.push(o);return ED.reg.length-1}
function sel(id,key,opts,val,extra=''){return `<select onchange="edSet(${id},'${key}',this.value)" ${extra}>${Object.entries(opts).map(([k,l])=>`<option value="${esc(k)}" ${String(val??'')===k?'selected':''}>${esc(l)}</option>`).join('')}</select>`}
function condSel(id,key,val){val=val||'';const isC=String(val).startsWith('count:'),isX=val&&typeof val==='object';
  return `<select onchange="edCondPick(${id},'${key}',this.value)">${Object.entries(CONDS_BASE).map(([k,l])=>`<option value="${esc(k)}" ${!isC&&!isX&&val===k?'selected':''}>${esc(l)}</option>`).join('')}<option value="count" ${isC?'selected':''}>How many of something (count)…</option><option value="expr" ${isX?'selected':''}>Custom expression${isX?': '+esc(exprText(val)):'…'}</option></select>${isC?countEd(id,key,val,true):''}${isX?exprEd(id,key,val):''}`}
function exprEd(id,key,val){return `<input type="text" class="expr" size="46" value="${esc(JSON.stringify(val))}" title="Expression (data/conditions.js): {cmp:[a,op,b]}, {count:{...}}, {v:'me.pop'}, {rank:...}, {and:[...]}" onchange="edSetExpr(${id},'${key}',this.value)">`}
function edSetExpr(id,key,v){try{ED.reg[id][key]=JSON.parse(v);edCommit()}catch(e){alert('Not valid JSON: '+e.message)}}
function countEd(id,key,val,withCmp){const q=parseCount(val);const u=(part,opts,cur)=>`<select onchange="edCount(${id},'${key}','${part}',this.value)">${Object.entries(opts).map(([k,l])=>`<option value="${esc(k)}" ${String(cur)===k?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const nums=Object.fromEntries((withCmp?Array.from({length:21},(_,i)=>i):[-3,-2,-1,1,2,3,4,5]).map(v=>[String(v),String(v)]));
  return `<span class="tgted">${withCmp?'':u('n',nums,q.n)+' per '}${u('what',COUNT_WHAT,q.what)} <label>faction ${u('fac',Object.fromEntries([...FACTIONS,'chosen'].map(f=>[f,f?facL(f):'Any'])),q.fac)}</label>${withCmp?' is '+u('cmp',COUNT_CMP,q.cmp)+' '+u('n',nums,q.n):''}</span>`}
function edCondPick(id,key,v){if(v==='count')v='count:unitsHere:>=:3:';if(v==='expr')v={cmp:[{v:'me.pop'},'>=',0]};edSet(id,key,v)}
function edCount(id,key,part,v){const o=ED.reg[id];const amt=String(o[key]).split(':')[2]==='';const q=parseCount(o[key]);q[part]=part==='n'?+v:v;o[key]=`count:${q.what}:${amt?'':q.cmp}:${q.n}:${q.fac}`;edCommit()}
function numIn(id,key,val){const isC=typeof val==='string'&&val.startsWith('count:'),isX=val&&typeof val==='object';
  return `<select onchange="edSetNum(${id},'${key}',this.value)" class="nsel">${[...Array.from({length:21},(_,i)=>i-10),99].map(v=>`<option value="${v}" ${val===v?'selected':''}>${v}</option>`).join('')}${Object.entries(NUM_SPECIAL).map(([k,l])=>`<option value="${k}" ${val===k?'selected':''}>X: ${esc(l)}</option>`).join('')}<option value="count" ${isC?'selected':''}>X: count of something…</option><option value="expr" ${isX?'selected':''}>X: custom expression${isX?' ('+esc(exprText(val))+')':'…'}</option></select>${isC?countEd(id,key,val,false):''}${isX?exprEd(id,key,val):''}`}
function tgtEditor(sid,t){
  const id=reg({s:ED.reg[sid]});
  const mode=t==='self'?'self':t==='last'?'last':t==='source'?'source':'pick';
  let h=`<select onchange="edTgtMode(${sid},this.value)"><option value="pick" ${mode==='pick'?'selected':''}>Choose a target</option><option value="self" ${mode==='self'?'selected':''}>This card</option><option value="last" ${mode==='last'?'selected':''}>That card (from the step before, or the one that caused the trigger)</option><option value="source" ${mode==='source'?'selected':''}>The card that targeted it (targeted triggers)</option></select>`;
  if(mode==='pick'){const tid=reg(t);
    h+=sel(tid,'kind',TGT_KIND,t.kind||'card')+sel(tid,'where',TGT_WHERE,t.where||'any')+sel(tid,'owner',TGT_OWNER,t.owner||'any')+
      `<select onchange="edSet(${tid},'faction',this.value)" title="Only this faction">${[...FACTIONS,'chosen'].map(f=>`<option value="${f}" ${(t.faction||'')===f?'selected':''}>${f?'Only '+facL(f):'Any faction'}</option>`).join('')}</select>`+
      [['notSelf','not this card'],['hasVotes','with votes on it'],['notLast','not that card'],['distinct','not already chosen by this ability'],['weaker','with less Attack than this']].map(([k,l])=>`<label class="ck2"><input type="checkbox" ${t[k]?'checked':''} onchange="edSet(${tid},'${k}',this.checked)"> ${l}</label>`).join('')+
      `<label class="ck2">cost $<input type="number" min="0" max="9" style="width:44px" value="${t.costMin??''}" onchange="edSet(${tid},'costMin',this.value===''?null:+this.value)" title="Minimum shop cost (blank = any)"> to $<input type="number" min="0" max="9" style="width:44px" value="${t.costMax??''}" onchange="edSet(${tid},'costMax',this.value===''?null:+this.value)" title="Maximum shop cost (blank = any)"></label>`+
      `<span class="zsel">Zones: ${Object.entries(TZONES).map(([z,l])=>`<label class="ck2"><input type="checkbox" ${zonesOf(t).includes(z)?'checked':''} onchange="edZone(${tid},'${z}',this.checked)"> ${l}</label>`).join('')}</span>`;}
  return `<span class="tgted">${h}</span>`;
}
// Action menu grouped by category from the registry: primitives (marked •) and keywords (data/keywords.js) under their category.
function actSelect(id,val){const cur=ACTION_ALIASES[val]&&!PRIM[val]&&!KEYWORDS[val]?null:val;let h=`<select onchange="edSetAction(${id},this.value)">`;let seen=false;
  const o=(k,l,p)=>{if(k===val)seen=true;return `<option value="${esc(k)}" ${val===k?'selected':''}>${p?'• ':''}${esc(l)}</option>`};
  for(const [c,cl] of Object.entries(CATS)){const ps=Object.entries(PRIM).filter(([k,d])=>d.cat===c&&!d.hidden).map(([k,d])=>o(k,d.label,1));const ks=Object.entries(KEYWORDS).filter(([k,d])=>kwCat(k)===c&&(!d.hidden||k===val)).map(([k,d])=>o(k,d.label));
    if(ps.length+ks.length)h+=`<optgroup label="${esc(cl)}">${ps.join('')}${ks.join('')}</optgroup>`}
  if(!seen)h+=`<optgroup label="Other"><option value="${esc(val)}" selected>${esc(actionDef(val)?actionDef(val).label:val)}</option></optgroup>`;return h+'</select>'}
function stepEditor(listId,i,s,depth){
  const id=reg(s);const A=actionDef(s.a)||{params:[]};
  let h=`<div class="step"><div class="srow"><span class="sn">${i+1}.</span>${actSelect(id,s.a)}`;
  for(const [k,type,label] of A.params){
    if(type==='num')h+=`<label>${label} ${numIn(id,k,s[k]??1)}</label>`;
    else if(type==='who')h+=`<label>${label} ${sel(id,k,WHO,s[k]||'me')}</label>`;
    else if(type==='onVote')h+=`<label>${label} ${sel(id,k,ON_VOTE,s[k]||'self')}</label>`;
    else if(type==='onAtk')h+=`<label>${label} ${sel(id,k,ON_ATK,s[k]||'self')}</label>`;
    else if(type==='whereCorp')h+=`<label>${label} ${sel(id,k,WHERE_CORP,s[k]||'here')}</label>`;
    else if(type==='gfac')h+=`<label>${label} <select onchange="edSet(${id},'gfac',this.value)"><option value="choose" ${s.gfac==='choose'?'selected':''}>You choose</option>${FACTIONS.filter(Boolean).map(f=>`<option value="${f}" ${(s.gfac||'Fascist')===f?'selected':''}>${f}</option>`).join('')}</select></label>`;
    else if(type==='dur')h+=`<label>${label} ${sel(id,k,{turn:'Until end of turn',perm:'While it stays in play'},s[k]||'turn')}</label>`;
    else if(type==='cantSel')h+=`<label>${label} ${sel(id,k,CANTS,s[k]||'targetOpp')}</label>`;
    else if(type==='shopCost')h+=`<label>${label} ${sel(id,k,{1:'$1 pile',2:'$2 pile',3:'$3+ pile'},String(s[k]||1))}</label>`;
    else if(type==='revTo')h+=`<label>${label} ${sel(id,k,{all:'Everyone',me:'You only'},s[k]||'all')}</label>`;
    else if(type==='revUntil')h+=`<label>${label} ${sel(id,k,{zone:'It changes zones',turn:'End of turn'},s[k]||'zone')}</label>`;
    else if(type==='res')h+=`<label>${label} ${sel(id,k,{money:'$',pop:'Popularity',vp:'VP',votes:'Votes (placed on your cards)'},s[k]||'money')}</label>`;
    else if(type==='stat')h+=`<label>${label} ${sel(id,k,{atk:'Attack',votes:'Votes',entX:'Entrench X',corp:'Corporation size'},s[k]||'atk')}</label>`;
    else if(type==='status')h+=`<label>${label} ${sel(id,k,{silenced:'Silenced until end of turn',activated:'Can activate again',entrenched:'Loses Entrenched',skipDiscard:'May skip discarding',corpChoice:'Corporations give a resource of your choice',cant:"Can't...",faction:'Gains a faction type',noTargetUnits:"Units can't be targeted"},s[k]||'silenced')}</label>`;
    else if(type==='zoneNew')h+=`<label>${label} ${sel(id,k,{play:'Play (into a District)',hand:'Hand',deckTop:'Top of deck',deck:'Shuffled into deck',discard:'Discard'},s[k]||'discard')}</label>`;
    else if(type==='nameFrom')h+=`<label>${label} ${sel(id,k,{'':'Every card in the game',mine:'Only cards this player owns (any zone)'},s[k]||'')}</label>`;
    else if(type==='chooseWhat')h+=`<label>${label} ${sel(id,k,{cardName:'A card name',faction:'A card type',district:'A District',number:'A number',player:'A player'},s[k]||'cardName')}</label>`;
    else if(type==='auctionRes')h+=`<label>${label} ${sel(id,k,{pop:'Popularity',money:'$'},s[k]||'pop')}</label>`;
    else if(type==='text1')h+=`<label>${label} <input type="text" size="8" value="${esc(s[k]||'')}" placeholder="name" onchange="edSet(${id},'${k}',this.value)"></label>`;
    else if(type==='varScope')h+=`<label>${label} ${sel(id,k,{'':'This ability only',card:'This card (while it is in play)'},s[k]||'')}</label>`;
    else if(type==='factionNot'){if(s.what==='faction')h+=`<label>${label} <select onchange="edSet(${id},'not',this.value)">${FACTIONS.map(f=>`<option value="${f}" ${(s.not||'')===f?'selected':''}>${f||'(none)'}</option>`).join('')}</select></label>`}
    else if(type==='zone')h+=`<label>${label} ${sel(id,k,ZONE_TO,s[k]||'hand')}</label>`;
    else if(type==='faction'&&['allHere','myUnits','myUnitsHere','district','lastD'].includes(s.on))h+=`<label>${label} <select onchange="edSet(${id},'faction',this.value)">${FACTIONS.map(f=>`<option value="${f}" ${(s.faction||'')===f?'selected':''}>${f||'Any'}</option>`).join('')}</select></label>`;
    else if(type==='mass')h+=`<label>${label} ${tgtEditor(id,s.tgt&&typeof s.tgt==='object'?s.tgt:{kind:'card',where:'any',owner:'any'})}</label>`;
    else if(type==='tgt'&&(!['votes','atk','modify'].includes(s.a)||s.on==='target'||s.on==='self'||s.stat==='entX'||s.remove||s.moveTo))h+=`<label>${label} ${tgtEditor(id,s.tgt||{kind:'card',where:'any',owner:'any'})}</label>`;
    else if(type==='whereCorpT')h+=`<label>${label} ${sel(id,k,{any:'Any District',here:'This District'},s[k]||'any')}</label>`;
    else if(type==='ownerCorp')h+=`<label>${label} ${sel(id,k,{any:'Anyone',me:'Yours',opp:"An opponent's",president:"The President's"},s[k]||'any')}</label>`;
    else if(type==='forOver')h+=`<label>${label} ${sel(id,k,{districts:'Each District',players:'Each player (chosen below)'},s[k]||'districts')}</label>`;
    else if(type==='swapWith')h+=`<label>${label} ${sel(id,k,{deckTop:'The top card of its controller\'s deck'},s[k]||'deckTop')}</label>`;
    else if(type==='wherePlay')h+=`<label>${label} ${sel(id,k,{choose:'A District you choose',here:'This District'},s[k]||'choose')}</label>`;
    else if(type==='ctl')h+=`<label>${label} ${sel(id,k,{owner:"The card's controller",you:'You',mine:'You (same as "You")'},s[k]||'owner')}</label>`;
    else if(type==='until')h+=`<label>${label} ${sel(id,k,UNTIL,s[k]||'turn')}</label>`;
    else if(type==='check')h+=`<label class="ck2"><input type="checkbox" ${s[k]?'checked':''} onchange="edSet(${id},'${k}',this.checked)"> ${label}</label>`;
    else if(type==='text')h+=`<textarea rows="2" oninput="edSetQuiet(${id},'text',this.value)" onchange="edSet(${id},'text',this.value)" placeholder="What the player does by hand">${esc(s.text||'')}</textarea>`;
  }
  h+=`<label>Only ${condSel(id,'if',s.if||'')}</label><label class="ck2"><input type="checkbox" ${s.may?'checked':''} onchange="edSet(${id},'may',this.checked)"> optional ("you may")</label>`;
  h+=`<span class="sp"></span><button title="Move up" onclick="edMove(${listId},${i},-1)">↑</button><button title="Move down" onclick="edMove(${listId},${i},1)">↓</button><button title="Delete step" onclick="edDel(${listId},${i})">✕</button></div>`;
  if(s.a==='chooseOne'){const oid=reg(s.options=s.options||[]);h+=`<div class="nest">${s.options.map((o,j)=>{const lid=reg(o);return `<div class="opt"><div class="srow"><b>Option ${j+1}</b><input type="text" value="${esc(o.label||'')}" onchange="edSet(${lid},'label',this.value)"><span class="sp"></span><button onclick="edDel(${oid},${j})">Remove option</button></div>${stepsEditor(o.do=o.do||[],depth+1)}</div>`}).join('')}<button onclick="edAddOpt(${oid})">+ Add option</button></div>`}
  if(['forEachDistrict','inThatD','forEach','inDistrict','auction'].includes(s.a)){h+=`<div class="nest"><div class="opt">${stepsEditor(s.do=s.do||[],depth+1)}</div></div>`}
  if(s.a==='byDistrict'){h+=`<div class="nest">${['A','B','C'].map(k=>`<div class="opt"><b>District ${k}</b>${stepsEditor(s[k]=s[k]||[],depth+1)}</div>`).join('')}</div>`}
  return h+`</div>`;
}
function stepsEditor(list,depth=0){const lid=reg(list);return `<div class="steps">${list.map((s,i)=>stepEditor(lid,i,s,depth)).join('')}<button class="addstep" onclick="edAddStep(${lid})">+ Add step</button></div>`}
// Persistent-effect editor: everything comes from the MODS registry (its label, parameter list and whether it has a scope).
function modEditor(aid,a){const M=MODS[a.mod]||MODS.atkPlus;let h=`<label>Effect ${sel(aid,'mod',PMODS,a.mod||'atkPlus')}</label>`;
  for(const [k,type,label] of M.params){
    if(type==='num')h+=`<label>${label} ${numIn(aid,k,a[k]??1)}</label>`;
    else if(type==='cantSel')h+=`<label>${label} ${sel(aid,k,CANTS,a[k]||'targetOpp')}</label>`;
    else if(type==='check')h+=`<label class="ck2"><input type="checkbox" ${a[k]?'checked':''} onchange="edSet(${aid},'${k}',this.checked)"> ${label}</label>`;
    else if(type==='whoRank')h+=`<label>${label} ${sel(aid,k,{'':'Every player',leastVP:'The player(s) with the least VP',mostVP:'The player(s) with the most VP'},a[k]||'')}</label>`;
    else if(type==='resEnter')h+=`<label>${label} ${sel(aid,k,{money:'$',pop:'Popularity'},a[k]||'money')}</label>`;
    else if(type==='facP')h+=`<label>${label} <select onchange="edSet(${aid},'faction',this.value)">${FACTIONS.map(f=>`<option value="${f}" ${(a.faction||'')===f?'selected':''}>${f||'Any'}</option>`).join('')}</select></label>`;
    else if(type==='gfacP'){const d=a.mod==='grantAct'?'Progressive':'Fascist';h+=`<label>${label} <select onchange="edSet(${aid},'gfac',this.value)">${[...FACTIONS.filter(Boolean),'var:type'].map(f=>`<option value="${f}" ${(a.gfac||d)===f?'selected':''}>${f==='var:type'?'The chosen type (var:type)':f}</option>`).join('')}</select></label>`}}
  h+=`<label>Only while ${condSel(aid,'if',a.if||'')}</label>`;
  if(M.scope!==false)h+=`<label>Applies to ${sel(aid,'scope',PSCOPE,a.scope||'self')}</label>`;
  if(['othersFaction','allFaction','district'].includes(a.scope)&&M.scope!==false&&!M.params.some(q=>q[1]==='facP'))h+=`<label>Faction <select onchange="edSet(${aid},'faction',this.value)">${FACTIONS.map(f=>`<option value="${f}" ${(a.faction||'')===f?'selected':''}>${f||'Any'}</option>`).join('')}</select></label>`;
  return h}
// Replacement-effect editor (on:'replace'): event, who causes it, optional payment, what it does instead.
function replaceEditor(aid,a){const mid=reg(a.match=a.match||{});const m=a.match;
  return `<label>Instead of: ${sel(aid,'event',REPLACE_EVENTS,a.event||'killOrPurge')}</label><label>Caused by ${sel(mid,'by',{'':'Anyone',me:'You (this card\'s controller)',opp:'An opponent'},m.by||'')}</label>`
   +(['killOrPurge','zoneMove','targeted'].includes(a.event)?`<label class="ck2"><input type="checkbox" ${m.self?'checked':''} onchange="edSet(${mid},'self',this.checked)"> only this card</label><label class="ck2"><input type="checkbox" ${m.of==='notBy'?'checked':''} onchange="edSet(${mid},'of',this.checked?'notBy':'')"> not the causer's own card</label><label class="ck2"><input type="checkbox" ${m.kind==='unit'?'checked':''} onchange="edSet(${mid},'kind',this.checked?'unit':'')"> units only</label>`:'')
   +(a.event==='chooseTarget'?`<label>Restrict ${sel(aid,'restrict',{'':'(nothing)',self:'All targets must target this card if possible'},a.restrict||'')}</label>`:'')
   +`<label class="ck2"><input type="checkbox" ${a.may?'checked':''} onchange="edSet(${aid},'may',this.checked)"> optional (you may)</label><label>Pay popularity <input type="number" min="0" max="9" style="width:44px" value="${(a.cost&&a.cost.pop)||0}" onchange="edSet(${aid},'cost',+this.value?{pop:+this.value}:null)"></label>`
   +`<label>Then <select onchange="edReplaceThen(${aid},this.value)">${Object.entries({'':'(carry on)',last:'Carry on with the card the steps picked, killed (that card)',choose:'Put the card in a zone you choose',cancel:'It does not happen'}).map(([k,l])=>`<option value="${k}" ${(a.cancel?'cancel':a.redirect?(a.redirect.card==='last'?'last':'choose'):'')===k?'selected':''}>${l}</option>`).join('')}</select></label>`}
function edReplaceThen(id,v){const a=ED.reg[id];delete a.cancel;delete a.redirect;if(v==='cancel')a.cancel=true;else if(v==='last')a.redirect={card:'last',to:'discard'};else if(v==='choose')a.redirect={to:'choose'};edCommit()}
// Ability list editor (cards and policies): returns {abl: list id, abHTML}
function edAbilities(r){
  const abl=reg(r.abilities);
  const abHTML=r.abilities.map((a,i)=>{const aid=reg(a);return `<div class="abil"><div class="srow"><b>Ability ${i+1}</b><select onchange="edTrig(${aid},this.value)">${Object.entries(TRIG_MENU).map(([k,l])=>`<option value="${k}" ${(['whenever','persistent'].includes(a.on)?'whileInPlay':a.on)===k?'selected':''}>${esc(l)}</option>`).join('')}</select>${['whenever','persistent'].includes(a.on)?`<select onchange="edTrig(${aid},this.value)">${Object.entries(WIP_KIND).map(([k,l])=>`<option value="${k}" ${a.on===k?'selected':''}>${l}</option>`).join('')}</select>`:''}
    ${a.on==='whenever'?`<label>Event ${sel(aid,'event',EVENTS,a.event||'activated')}</label><label>Where/who ${sel(aid,'scope',EV_SCOPE,a.scope||'any')}</label><label>Card faction <select onchange="edSet(${aid},'faction',this.value)">${FACTIONS.map(f=>`<option value="${f}" ${(a.faction||'')===f?'selected':''}>${f||'Any'}</option>`).join('')}</select></label>`:''}
    ${a.on==='targeted'?`<label>By ${sel(aid,'by',{'':'Anyone (including you)',opp:'An opponent'},a.by||'')}</label>`:''}${a.on==='targeted'||a.on==='whenever'?`<label class="ck2"><input type="checkbox" ${a.once?'checked':''} onchange="edSet(${aid},'once',this.checked)"> once per turn</label>`:''}
    ${a.on==='zoneAct'?`<span class="zsel">Usable while in: ${['hand','discard','purge','classified'].map(z=>`<label class="ck2"><input type="checkbox" ${(a.zones||[]).includes(z)?'checked':''} onchange="edZT(${aid},'zones','${z}',this.checked)"> ${ZKEYS[z]}</label>`).join('')}</span>`:''}
    ${a.on==='zone'?`<span class="zsel">Into: ${Object.entries(ZKEYS).filter(([z])=>z!=='shop'&&z!=='deck').map(([z,l])=>`<label class="ck2"><input type="checkbox" ${(a.to||[]).includes(z)?'checked':''} onchange="edZT(${aid},'to','${z}',this.checked)"> ${l}</label>`).join('')}</span><span class="zsel">From (none ticked = anywhere): ${Object.entries(ZKEYS).map(([z,l])=>`<label class="ck2"><input type="checkbox" ${(a.from||[]).includes(z)?'checked':''} onchange="edZT(${aid},'from','${z}',this.checked)"> ${l}</label>`).join('')}</span><label class="ck2"><input type="checkbox" ${a.notCleanup?'checked':''} onchange="edSet(${aid},'notCleanup',this.checked)"> not when discarded from play at clean up</label>`:''}
    ${a.on==='persistent'?modEditor(aid,a):''}${a.on==='replace'?replaceEditor(aid,a):''}
    ${a.on==='note'||a.on==='persistent'?'':a.on==='replace'?`<label>Only while ${condSel(aid,'if',a.if||'')}</label>`:`<label>Only ${condSel(aid,'if',a.if||'')}</label>${a.on==='activate'?`<label>Must activate ${sel(aid,'must',MUST_OPTS(),a.must||'')}</label>`:''}<label>Cost <select onchange="edPay(${aid},this.value)"><option value="">None</option>${[1,2,3,4,5,6].map(n=>`<option value="pop:${n}" ${a.pay&&a.pay.pop===n?'selected':''}>Pay ${n} popularity</option>`).join('')}${[1,2,3,4,5].map(n=>`<option value="money:${n}" ${a.pay&&a.pay.money===n?'selected':''}>Pay $${n}</option>`).join('')}</select></label>`}
    <span class="sp"></span><button onclick="edMove(${abl},${i},-1)">↑</button><button onclick="edMove(${abl},${i},1)">↓</button><button onclick="edDel(${abl},${i})">Delete ability</button></div>
    ${a.on==='note'?`<textarea rows="2" oninput="edSetQuiet(${aid},'text',this.value)" onchange="edSet(${aid},'text',this.value)">${esc(a.text||'')}</textarea>`:a.on==='persistent'&&!(MODS[a.mod]&&MODS[a.mod].steps)?'':stepsEditor(a.do=a.do||[])}
    <div class="muted rd">Reads as: ${fill(esc(abilityText(a)))}</div></div>`}).join('');
  return {abl,abHTML}}
function edRender(){
  edNoteFlush();
  if(ED.kind==='policies'){edRenderPolicy();return}
  ED.reg=[];const d=Object.values(CARDS).find(x=>x.name===ED.name);if(!d)return;
  const r=normRule(clone(ruleFor(d.name)));r.abilities=r.abilities||[];ED.work=r;const rid=reg(r);
  const st=r.stats=r.stats||{};const sid=reg(st);const pr=PRINTED[slug(d.name)];
  const {abl,abHTML}=edAbilities(r);
  $('#edMain').innerHTML=`<div class="edhead"><div class="big" style="background-image:url('${d.img}')"></div>
   <div class="edinfo"><h2>${esc(d.name)} <span class="stat" style="background:${STATUS_COL[d.status]}">${STATUS_LBL[d.status]}</span></h2>
   <div class="printed">${fill(esc(CARD_TEXT[d.name]||'(no text)')).replace(/\n/g,'<br>')}</div>
   <div class="srow wrap"><label>Popularity <input type="number" min="-20" max="20" value="${d.pop}" onchange="edStat(${sid},'pop',this.value)"></label>
    <label>Attack <input type="text" size="3" value="${d.atk==null?'':d.atk}" placeholder="not a unit" onchange="edStat(${sid},'atk',this.value)"></label>
    <label>Cost $<input type="number" min="0" max="20" value="${d.cost==null?'':d.cost}" onchange="edStat(${sid},'cost',this.value)"></label>
    <span class="zsel">Factions: ${FACTIONS.filter(Boolean).map(f=>`<label class="ck2"><input type="checkbox" ${d.factions.includes(f)?'checked':''} onchange="edFac(${sid},'${f}',this.checked)"> ${f}</label>`).join('')}</span></div>
   <div class="muted small">Categories: ${cardCategories(slug(d.name)).map(k=>esc(CATS[k])).join(', ')||'none'}${cardTags(slug(d.name)).length?' ('+cardTags(slug(d.name)).join(', ')+')':''}</div>
   <div class="muted small">Printed: popularity ${pr.pop}, Attack ${pr.atk==null?'none':pr.atk}, cost ${pr.cost==null?'none':'$'+pr.cost}, ${pr.factions.join(' ')}. Attack blank = not a unit.</div>
   <div class="srow wrap"><label>Has votes ${numIn(rid,'votes',r.votes||0)}</label><label>only ${condSel(rid,'votesIf',r.votesIf||'')}</label>
    <label>Attack ${sel(rid,'atkPlus',ATKPLUS,r.atkPlus||'')}</label>
    <label>Entrenched ${sel(rid,'entrenched',entrOpts(),r.entrenched||'')}</label>${r.entrenched==='cost'?`<div style="width:100%"><span class="muted small">Cost to stay Entrenched at clean up:</span>${stepsEditor(r.entCost=r.entCost||[])}</div>`:''}
    <label title="Entrenched X: the card stays in play for X clean ups after it is played">Entrenched X <select onchange="edEntX(${rid},this.value)">${[0,1,2,3,4,5,6,7,8,9,10].map(n=>`<option value="${n}" ${entXOf(r)===n?'selected':''}>${n?n+' turn'+(n>1?'s':''):'None'}</option>`).join('')}</select></label></div>
   <div class="srow"><button onclick="edResetCard()" ${RULE_OVR[d.name]?'':'disabled'}>Reset this card to default</button></div></div></div>
   ${edNotesBlock(d.name)}${edImageBlock(d)}
   <h3>Abilities</h3>${abHTML||'<p class="muted">No abilities.</p>'}
   <div class="srow"><button class="primary" onclick="edAddAb('activate')">+ Activate ability</button><button onclick="edAddAb('phaseEnd')">+ Phase End</button><button onclick="edAddAb('zone')">+ When put into a zone</button><button onclick="edAddAb('targeted')">+ When targeted</button><button onclick="edAddAb('zoneAct')">+ Activate from another zone</button><button onclick="edAddAb('whenever')">+ While in play</button><button onclick="edAddAb('replace')">+ Replacement effect</button><button onclick="edAddAb('buyCost')">+ Cost to buy</button><button onclick="edAddAb('bought')">+ When bought</button><button onclick="edAddAb('note')">+ Rule text only</button></div>
   <h3>How the game reads this card</h3><p class="rd">${fill(esc(describeRule(r)))||'<span class="muted">Nothing.</span>'}</p>`;
  edTail();
}
function edTail(){const L=$('#edList'),focus=document.activeElement&&document.activeElement.id==='edq';if(!L.firstChild||!focus)L.innerHTML=edList();edRenderList();
  const on=L.querySelector('.edl-it.on');if(on&&ED.scrollTo!==ED.name){on.scrollIntoView({block:'nearest'});ED.scrollTo=ED.name}}
// Policy editor: the same ability editor as cards (rules in data/policies.js, edits saved in race-card-rules-v1 under the policy name).
function edRenderPolicy(){
  ED.reg=[];let p=POLICY_DATA.find(x=>x.name===ED.name);if(!p){p=POLICY_DATA[0];ED.name=p.name}
  const r=normRule(clone(ruleFor(p.name)));r.abilities=r.abilities||[];ED.work=r;reg(r);
  const {abl,abHTML}=edAbilities(r);
  $('#edMain').innerHTML=`<div class="edhead"><div class="edinfo"><h2>${esc(p.name)}</h2>${policyHTML(polInst(p))}
    <div class="muted small">A policy applies to the District it is enacted in: "here" means that District. Triggers: start of turn, Phase End (every time / only if someone controls the District, run by them), start of Election, whenever..., persistent rules (District rules and persistent effects with "Applies to: every card in this District"). The corporation yield and the printed text are part of the policy data (data/policies.js).</div>
    <div class="srow"><button onclick="edResetCard()" ${RULE_OVR[p.name]?'':'disabled'}>Reset this policy to default</button></div></div></div>
   ${edNotesBlock(p.name)}
   <h3>Abilities</h3>${abHTML||'<p class="muted">No abilities.</p>'}
   <div class="srow"><button class="primary" onclick="edAddAb('turnStart')">+ Start of turn</button><button onclick="edAddAb('phaseEnd')">+ Phase End</button><button onclick="edAddAb('controllerPhaseEnd')">+ Phase End (controller)</button><button onclick="edAddAb('electionStart')">+ Start of Election</button><button onclick="edAddAb('whenever')">+ Whenever...</button><button onclick="edAddAb('persistent')">+ Persistent rule</button><button onclick="edAddAb('replace')">+ Replacement effect</button></div>
   <h3>How the game reads this policy</h3><p class="rd">${fill(esc(describeRule(r)))||'<span class="muted">Nothing.</span>'}</p>`;
  edTail();
}
function edCommit(){
  const r=ED.work;if(r.stats&&!Object.keys(r.stats).length)delete r.stats;
  RULE_OVR[ED.name]=clone(r);
  if(JSON.stringify(RULE_OVR[ED.name])===JSON.stringify(DEFAULT_RULES[ED.name]||POLICY_RULES[ED.name]))delete RULE_OVR[ED.name];
  localStorage.setItem(RULES_KEY,JSON.stringify(RULE_OVR));
  if(ED.kind==='policies')compilePolicy(POLICY_DATA.find(p=>p.name===ED.name));else compileCard(slug(ED.name));edRender();
}
function clean(o,k,v){if(v===''||v===false||v==null)delete o[k];else o[k]=v}
function edSet(id,k,v){clean(ED.reg[id],k,v);edCommit()}
function edEntX(id,v){const r=ED.reg[id];delete r.ent1;if(+v)r.entX=+v;else delete r.entX;edCommit()}
function edZone(id,z,on){const t=ED.reg[id];let zs=zonesOf(t).filter(k=>k!==z);if(on)zs.push(z);if(!zs.length)zs=['play'];delete t.anyZone;delete t.discard;delete t.inPlay;t.zones=Object.keys(TZONES).filter(k=>zs.includes(k));if(t.zones.length===1&&t.zones[0]==='play')delete t.zones;edCommit()}
function edTrig(id,v){const a=ED.reg[id];const keep=a.do||[];Object.keys(a).forEach(k=>delete a[k]);
  if(v==='whileInPlay'||v==='whenever')Object.assign(a,{on:'whenever',event:'bought',scope:'mine',do:keep});
  else if(v==='persistent')Object.assign(a,{on:'persistent',mod:'atkPlus',n:1,scope:ED.kind==='policies'?'district':'myUnits',do:[]});
  else if(v==='note')Object.assign(a,{on:'note',do:[],text:''});else if(v==='replace')Object.assign(a,{on:'replace',event:'killOrPurge',match:{by:'opp'},do:keep});
  else if(v==='zone')Object.assign(a,{on:'zone',to:['discard'],do:keep});else if(v==='zoneAct')Object.assign(a,{on:'zoneAct',zones:['discard'],do:keep});else Object.assign(a,{on:v,do:keep});edCommit()}
function edZT(id,key,z,on){const a=ED.reg[id];let l=(a[key]||[]).filter(k=>k!==z);if(on)l.push(z);if(l.length)a[key]=Object.keys(ZKEYS).filter(k=>l.includes(k));else delete a[key];edCommit()}
function edSetQuiet(id,k,v){ED.reg[id][k]=v}
function edSetNum(id,k,v){if(v==='count')v='count:myUnitsHere::1:';if(v==='expr')v={v:'me.pop',atLeast:0};if(typeof v==='object'){ED.reg[id][k]=v;edCommit();return}const n=/^-?\d+$/.test(v)?+v:v;if(k==='votes'&&n===0)delete ED.reg[id][k];else ED.reg[id][k]=n;edCommit()}
function edSetAction(id,a){const s=ED.reg[id];Object.keys(s).forEach(k=>delete s[k]);Object.assign(s,{a},clone(NEW_STEP[a]||{}));edCommit()}
function edTgtMode(sid,m){const s=ED.reg[sid];s.tgt=m==='pick'?{kind:'card',where:'any',owner:'any'}:m;edCommit()}
function edPay(id,v){const a=ED.reg[id];if(!v)delete a.pay;else{const [k,n]=v.split(':');a.pay={[k]:+n}}edCommit()}
function edStat(id,k,v){const st=ED.reg[id];const pr=PRINTED[slug(ED.name)];
  if(k==='pop')v=+v;if(k==='cost')v=v===''?null:+v;if(k==='atk')v=v.trim()===''?null:v.trim()==='*'?'*':+v;if(k==='factions')v=v.split(/[\s,]+/).filter(Boolean);
  if(JSON.stringify(v)===JSON.stringify(pr[k]))delete st[k];else st[k]=v;edCommit()}
function edFac(id,f,on){const d=Object.values(CARDS).find(x=>x.name===ED.name);let l=[...d.factions].filter(x=>x!==f);if(on)l.push(f);edStat(id,'factions',l.join(' '))}
function edAddStep(lid){ED.reg[lid].push({a:'money',n:1,who:'me'});edCommit()}
function edAddOpt(oid){ED.reg[oid].push({label:'Option '+(ED.reg[oid].length+1),do:[]});edCommit()}
function edAddAb(on){ED.work.abilities.push(on==='zoneAct'?{on,zones:['discard'],do:[]}:on==='note'?{on,do:[],text:''}:on==='zone'?{on,to:['discard'],do:[]}:on==='whenever'?{on,event:'bought',scope:'mine',do:[]}:on==='replace'?{on,event:'killOrPurge',match:{by:'opp'},do:[]}:on==='persistent'?{on,mod:'atkPlus',n:1,scope:ED.kind==='policies'?'district':'myUnits',do:[]}:{on,do:[]});edCommit()}
function edDel(lid,i){ED.reg[lid].splice(i,1);edCommit()}
function edMove(lid,i,dir){const l=ED.reg[lid];const j=i+dir;if(j<0||j>=l.length)return;[l[i],l[j]]=[l[j],l[i]];edCommit()}
function edResetCard(){delete RULE_OVR[ED.name];localStorage.setItem(RULES_KEY,JSON.stringify(RULE_OVR));if(ED.kind==='policies')compilePolicy(POLICY_DATA.find(p=>p.name===ED.name));else compileCard(slug(ED.name));edRender()}
function edResetAll(){if(!Object.keys(RULE_OVR).length)return;RULE_OVR={};localStorage.setItem(RULES_KEY,'{}');compileAll();edRender()}
function edExport(){
  const all={};edCards().forEach(d=>all[d.name]=clone(ruleFor(d.name)));POLICY_DATA.forEach(p=>all[p.name]=clone(ruleFor(p.name)));
  const txt=JSON.stringify({format:'race-card-rules',version:1,edited:Object.keys(RULE_OVR),rules:all,notes:clone(CARD_NOTES)},null,1);
  $('#edIO').hidden=false;$('#edIO').innerHTML=`<h3>Export card rules</h3><p class="muted">All ${edCards().length} cards (${Object.keys(RULE_OVR).length} edited). Copy this or download it, then share it or import it in another browser.</p><textarea id="edTxt" rows="14">${esc(txt)}</textarea><div class="srow"><button class="primary" onclick="navigator.clipboard.writeText($('#edTxt').value).then(()=>this.textContent='Copied')">Copy</button><button onclick="edDownload()">Download .json</button><button onclick="$('#edIO').hidden=true">Close</button></div>`;
}
function edDownload(fn,txt){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt!=null?txt:$('#edTxt').value],{type:'application/json'}));a.download=typeof fn==='string'?fn:'race-card-rules.json';a.click()}
function edImport(){
  $('#edIO').hidden=false;$('#edIO').innerHTML=`<h3>Import</h3><p class="muted">Paste exported JSON (card rules, notes or images). Cards in it replace your current rules for those cards; notes are merged.</p><textarea id="edTxt" rows="14"></textarea><div class="srow"><button class="primary" onclick="edDoImport()">Import</button><button onclick="$('#edIO').hidden=true">Cancel</button></div><p id="edErr" class="muted"></p>`;
}
function edDoImport(){
  try{const j=JSON.parse($('#edTxt').value);
    if(j&&j.format==='race-card-images'){edImportImages(j);return}
    if(j&&j.format==='race-card-notes'){const m={};(j.notes||[]).forEach(e=>{if(e&&e.name&&e.note)m[newName(e.name)]={text:e.note,updated:e.updated||new Date().toISOString()}});const k=Object.keys(m).length;Object.assign(CARD_NOTES,m);edNotesSave();$('#edIO').hidden=true;edRender();$('#edMsg').textContent=`Imported ${k} notes.`;return}
    if(j&&j.notes&&typeof j.notes==='object'&&!Array.isArray(j.notes)){for(const [nm,e] of Object.entries(j.notes)){if(e&&typeof e.text==='string'&&e.text)CARD_NOTES[newName(nm)]={text:e.text,updated:e.updated||new Date().toISOString()}}edNotesSave()}
    const rules=renameKeys(j.rules||(j.notes?{}:j));let n=0;
    for(const [name,r] of Object.entries(rules)){if(!(edCards().some(d=>d.name===name)||isPolName(name))||!r||typeof r!=='object')continue;
      if(JSON.stringify(r)===JSON.stringify(DEFAULT_RULES[name]||POLICY_RULES[name]))delete RULE_OVR[name];else RULE_OVR[name]=r;n++}
    localStorage.setItem(RULES_KEY,JSON.stringify(RULE_OVR));compileAll();$('#edIO').hidden=true;edRender();$('#edMsg').textContent=`Imported ${n} cards.`;
  }catch(e){$('#edErr').textContent='That is not valid JSON: '+e.message}
}

/* ---------- Card notes (bug reports for Claude) ---------- */
const NOTES_KEY='race-card-notes-v1';
let CARD_NOTES={};
try{CARD_NOTES=renameKeys(JSON.parse(localStorage.getItem(NOTES_KEY)||'{}')||{})}catch(e){CARD_NOTES={}}
let _noteT=null;
function edNotesSave(){clearTimeout(_noteT);_noteT=null;try{localStorage.setItem(NOTES_KEY,JSON.stringify(CARD_NOTES))}catch(e){}}
function edNoteFlush(){if(_noteT)edNotesSave()}
window.addEventListener('pagehide',edNoteFlush);
const edMark=n=>CARD_NOTES[n]?' <span class="notemark" title="Has a note">\u{1F4DD}</span>':'';
function edNoteCount(){return Object.keys(CARD_NOTES).length}
function edNoteBar(){const n=edNoteCount();return `<div class="ednotebar"><label class="ck2"><input type="checkbox" ${ED.onlyNotes?'checked':''} onchange="ED.onlyNotes=this.checked;edRenderList()"> Only cards with notes</label> <span id="edNoteCnt" class="muted small">${n} card${n===1?' has':'s have'} notes</span></div>`}
function edNoteRefresh(){const c=$('#edNoteCnt');if(c){const n=edNoteCount();c.textContent=`${n} card${n===1?' has':'s have'} notes`}edRenderList()}
function edNotesBlock(name){const e=CARD_NOTES[name];
  return `<div class="ednotes"><h3>Notes for Claude (what's wrong with this card)</h3><textarea id="edNote" rows="3" placeholder="Describe what is wrong or missing. Saved automatically." oninput="edNoteInput(this.value)">${esc(e?e.text:'')}</textarea>
  <div class="srow"><button id="edNoteClear" onclick="edNoteClear()" ${e?'':'disabled'}>Clear</button><button onclick="edNotesExport()">Export notes</button><button onclick="edNotesClearAsk()">Clear all notes</button><span id="edNoteAsk"></span><span class="muted small">Autosaves in this browser.</span></div></div>`}
function edNoteInput(v){const name=ED.name;
  if(v.trim()==='')delete CARD_NOTES[name];else CARD_NOTES[name]={text:v,updated:new Date().toISOString()};
  const b=$('#edNoteClear');if(b)b.disabled=!CARD_NOTES[name];
  clearTimeout(_noteT);_noteT=setTimeout(()=>{edNotesSave();edNoteRefresh()},300)}
function edNoteClear(){delete CARD_NOTES[ED.name];edNotesSave();const t=$('#edNote');if(t)t.value='';const b=$('#edNoteClear');if(b)b.disabled=true;edNoteRefresh()}
function edNotesClearAsk(){if(!edNoteCount())return;$('#edNoteAsk').innerHTML=`<span class="warn">Delete all ${edNoteCount()} notes? </span><button class="primary" onclick="edNotesClearAll()">Yes, clear all</button><button onclick="$('#edNoteAsk').innerHTML=''">Cancel</button>`}
function edNotesClearAll(){CARD_NOTES={};edNotesSave();edRender()}
function edNotesExport(){edNoteFlush();
  const rows=Object.entries(CARD_NOTES).filter(([n,e])=>e&&e.text).map(([name,e])=>{const pol=isPolName(name);
    const printed=pol?(POLICY_DATA.find(p=>p.name===name).text||''):((typeof CARD_TEXT!=='undefined'&&CARD_TEXT[name])||'');
    return {name,kind:pol?'policy':'card',note:e.text,updated:e.updated,printedText:printed,rule:clone(ruleFor(name)),edited:!!RULE_OVR[name]}});
  const txt=JSON.stringify({format:'race-card-notes',version:1,exported:new Date().toISOString(),count:rows.length,notes:rows},null,1);
  $('#edIO').hidden=false;$('#edIO').innerHTML=`<h3>Export notes</h3><p class="muted">${rows.length} note${rows.length===1?'':'s'}, each with the printed text and the current rule, so a Claude session can fix the card in data/rules.js. Copy it or download it.</p><textarea id="edTxt" rows="14">${esc(txt)}</textarea><div class="srow"><button class="primary" onclick="navigator.clipboard.writeText($('#edTxt').value).then(()=>this.textContent='Copied')">Copy</button><button onclick="edDownload('race-card-notes.json')">Download .json</button><button onclick="$('#edIO').hidden=true">Close</button></div>`;
  edDownload('race-card-notes.json',txt)}

/* ---------- Card image overrides (IndexedDB) ---------- */
let IMG_OVR={};
const edImgSlug=name=>{const k=Object.keys(CARDS).find(k=>CARDS[k].name===name);return k};
function imgDB(){return new Promise((res,rej)=>{if(typeof indexedDB==='undefined')return rej(new Error('no indexedDB'));const r=indexedDB.open('race-card-images',1);r.onupgradeneeded=()=>r.result.createObjectStore('images');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function imgAll(){const db=await imgDB();return new Promise((res,rej)=>{const o={};const c=db.transaction('images').objectStore('images').openCursor();c.onsuccess=()=>{const cur=c.result;if(cur){o[cur.key]=cur.value;cur.continue()}else res(o)};c.onerror=()=>rej(c.error)})}
async function imgPut(name,val){const db=await imgDB();return new Promise((res,rej)=>{const t=db.transaction('images','readwrite');if(val)t.objectStore('images').put(val,name);else t.objectStore('images').delete(name);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}
function imgApply(){Object.entries(CARDS).forEach(([k,d])=>{const o=IMG_OVR[d.name];d.img=o&&o.dataUrl?o.dataUrl:`cards/${k}.webp`})}
async function imgLoad(){try{IMG_OVR=await imgAll();for(const [a,b] of Object.entries(OLD_NAMES))if(IMG_OVR[a]){if(!IMG_OVR[b])await imgPut(b,IMG_OVR[a]);await imgPut(a,null)}renameKeys(IMG_OVR)}catch(e){IMG_OVR=renameKeys(IMG_OVR)}imgApply();if(typeof _nameRe!=='undefined')try{_nameRe=null}catch(e){}
  if(!$('#editor').hidden)edRender();if(typeof G!=='undefined'&&G)render()}
imgLoad();window.addEventListener('load',imgLoad);
function edImageBlock(d){const o=IMG_OVR[d.name],n=Object.keys(IMG_OVR).length;
  return `<div class="edimg"><h3>Card image</h3><div class="srow wrap"><img id="edThumb" class="thumb" alt="${esc(d.name)}" src="${esc(d.img)}"><label>Replace image\u2026 <input type="file" id="edFile" accept="image/*" onchange="edImgUpload(this.files[0])"></label>
  <button onclick="edImgRestore()" ${o?'':'disabled'}>Restore original</button><span class="muted small">${o?'Replaced in this browser.':'Original image.'} ${n} image${n===1?'':'s'} replaced.</span>
  <button onclick="edImgExport()">Export images</button><button onclick="edImgImportOpen()">Import images</button></div></div>`}
function edImgEncode(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{
  const W=400,H=560,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  const sc=Math.max(W/im.width,H/im.height),w=im.width*sc,h=im.height*sc;x.drawImage(im,(W-w)/2,(H-h)/2,w,h);URL.revokeObjectURL(u);
  let d=c.toDataURL('image/webp',0.85);if(!d.startsWith('data:image/webp'))d=c.toDataURL('image/jpeg',0.85);res(d)};im.onerror=()=>rej(new Error('Could not read that image'));im.src=u})}
async function edImgUpload(file){if(!file)return;const name=ED.name;
  try{const dataUrl=await edImgEncode(file);const v={dataUrl,updated:new Date().toISOString()};await imgPut(name,v);IMG_OVR[name]=v;imgApply();edRender();if(G)render();$('#edMsg').textContent='Image replaced.'}
  catch(e){$('#edMsg').textContent='Image failed: '+e.message}}
async function edImgRestore(){const name=ED.name;try{await imgPut(name,null)}catch(e){}delete IMG_OVR[name];imgApply();edRender();if(G)render()}
function edImgExport(){const images={};Object.entries(IMG_OVR).forEach(([n,o])=>images[n]=o.dataUrl);
  const txt=JSON.stringify({format:'race-card-images',version:1,images});
  $('#edIO').hidden=false;$('#edIO').innerHTML=`<h3>Export images</h3><p class="muted">${Object.keys(images).length} replaced image(s).</p><textarea id="edTxt" rows="6">${esc(txt)}</textarea><div class="srow"><button onclick="edDownload('race-card-images.json')">Download .json</button><button onclick="$('#edIO').hidden=true">Close</button></div>`;
  edDownload('race-card-images.json',txt)}
function edImgImportOpen(){edImport()}
async function edImportImages(j){let n=0;for(const [name,dataUrl] of Object.entries(renameKeys(j.images||{}))){if(!edImgSlug(name)||typeof dataUrl!=='string'||!dataUrl.startsWith('data:image/'))continue;
    const v={dataUrl,updated:new Date().toISOString()};try{await imgPut(name,v);IMG_OVR[name]=v;n++}catch(e){}}
  imgApply();$('#edIO').hidden=true;edRender();if(G)render();$('#edMsg').textContent=`Imported ${n} images.`}

Object.values(DEFAULT_RULES).forEach(normRule);
compileAll();
