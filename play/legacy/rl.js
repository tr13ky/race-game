/* ============================================================
   RL AI: a small neural network that makes the main decisions for "AI: RL" seats.
   It chooses which cards to lay and where, what to buy, which cards and Districts
   to target, and (when the game asks) whether to activate a card. Everything else
   (votes, Classified reveals...) falls back to the Hard AI.

   The network scores each legal option:  logit = MLP([state, option, card embedding]).
   It's trained by self-play with PPO (see rl/README.md); the weights live in
   data/rl-weights.js. This file only runs the network, so it has no dependencies.
   ============================================================ */
const RL={net:null,on:false};
const RL_FACS=['Progressive','Fascist','Foreigner','Corporate','Conspiracy','Citizen','Cabal','Parasite','Child'];
const RL_TYPES=['lay','buy','target','district','activate','choose','vote'];
const RL_MAXOPT=64;
const rlVW=()=>typeof vpWin==='function'?vpWin():(typeof VP_DEFAULT!=='undefined'?VP_DEFAULT:(typeof VP_WIN!=='undefined'?VP_WIN:12));

/* ---------- features (only what the deciding player can see) ---------- */
let _rlDSnap=null;
function _rlBuildDSnap(p){
  const ds=G.districts,out=new Array(ds.length);
  for(let d=0;d<ds.length;d++){
    const my=power(d,p.idx),ctl=controller(d),cp=canPlayHere(p,d)?1:0;
    let op=0;for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p){const pv=power(d,q.idx);if(pv>op)op=pv}}
    out[d]=[my,op,ctl,cp];
  }
  return out;
}
function rlOwned(p){const out=[...p.deck,...p.discard,...p.hand,...p.classified];for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let i=0;i<cs.length;i++)if(cs[i].owner===p.idx)out.push(cs[i])}return out}
function rlState(p){
  const s=[],VW=rlVW(),ps=G.players;
  let maxOppVP=0,sumOppVP=0,maxOppPop=-1e9,oppN=0;
  for(let i=0;i<ps.length;i++){const q=ps[i];if(q===p)continue;oppN++;if(q.vp>maxOppVP)maxOppVP=q.vp;sumOppVP+=q.vp;if(q.pop>maxOppPop)maxOppPop=q.pop}
  s.push(G.round/20,p.vp/VW,p.money/10,p.pop/10,p.deck.length/20,p.hand.length/10,p.discard.length/20,p.classified.length/2);
  let ownCount=p.deck.length+p.discard.length+p.hand.length+p.classified.length;
  const fc={};
  const addFacs=cs=>{for(let i=0;i<cs.length;i++){const fs=CARDS[cs[i].id].factions;if(fs)for(let j=0;j<fs.length;j++)fc[fs[j]]=(fc[fs[j]]||0)+1}};
  addFacs(p.deck);addFacs(p.discard);addFacs(p.hand);addFacs(p.classified);
  for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let i=0;i<cs.length;i++)if(cs[i].owner===p.idx){ownCount++;const fs=CARDS[cs[i].id].factions;if(fs)for(let j=0;j<fs.length;j++)fc[fs[j]]=(fc[fs[j]]||0)+1}}
  s.push(ownCount/30);
  s.push(maxOppVP/VW,(oppN?sumOppVP/oppN:0)/VW,(oppN?maxOppPop:0)/10,oppN===1?1:0,oppN===2?1:0,oppN===3?1:0,G.president===p.idx?1:0);
  const snap=_rlDSnap||_rlBuildDSnap(p);
  let myV=0,opV=0;
  for(let d=0;d<3;d++){const D=G.districts[d];if(!D){s.push(0,0,0,0,0,0,0);continue}
    const [myP,opP,ctl]=snap[d];let mv=0,ov=0,mc=0;const cs=D.cards;
    for(let i=0;i<cs.length;i++){const c=cs[i],v=c.faceUp?votesOn(c):0;if(c.owner===p.idx){mv+=v;mc++}else ov+=v}
    myV+=mv;opV+=ov;
    s.push(myP/10,opP/10,ctl===p.idx?1:0,ctl!=null&&ctl!==p.idx?1:0,mv/5,ov/5,mc/5)}
  s.push(myV/5,opV/5);
  const denom=Math.max(1,ownCount);
  for(let i=0;i<RL_FACS.length;i++)s.push((fc[RL_FACS[i]]||0)/denom);
  // S[48..70]: Corporations (6), Entrenched Carryover (8), Public Opp Resources (4), Turn Pop & Velocity (5)
  let leadOpp=null;
  for(let i=0;i<ps.length;i++){const q=ps[i];if(q===p)continue;if(!leadOpp||q.vp>leadOpp.vp||(q.vp===leadOpp.vp&&q.pop>leadOpp.pop))leadOpp=q}
  const oppIdx=leadOpp?leadOpp.idx:-1;
  let myCorp=0,myReadyCorp=0,oppCorp=0,oppReadyCorp=0,myCorpSlots=0,oppCorpSlots=0;
  const entPow=[0,0,0,0,0,0];let myEntV=0,oppEntV=0;
  const hasStays=typeof staysEntrenched==='function',hasAtkOf=typeof atkOf==='function',hasElse=typeof atkElsewhere==='function',hasVotesOn=typeof votesOn==='function';
  for(let d=0;d<3;d++){
    const D=G.districts[d];if(!D)continue;
    const corps=D.corps||[];let mcSlot=false,ocSlot=false;
    for(let i=0;i<corps.length;i++){const k=corps[i];
      if(k.owner===p.idx){myCorp++;if(!k.used)myReadyCorp++;mcSlot=true}
      else if(k.owner===oppIdx){oppCorp++;if(!k.used)oppReadyCorp++;ocSlot=true}
    }
    const P=D.policy||{};const ctlD=snap[d]?snap[d][2]:null;
    if(mcSlot||(ctlD===p.idx&&!P.noCorps&&(P.corpCash||P.f==='Corporate')))myCorpSlots++;
    if(ocSlot||(ctlD===oppIdx&&!P.noCorps&&(P.corpCash||P.f==='Corporate')))oppCorpSlots++;
    const cs=typeof cardsAt==='function'?cardsAt(d):D.cards;
    for(let i=0;i<cs.length;i++){const c=cs[i];
      if(!c.faceUp||!hasStays||!staysEntrenched(c))continue;
      const a=(hasAtkOf&&(!hasElse||!atkElsewhere(c)))?atkOf(c):0;
      if(c.owner===p.idx)entPow[d*2]+=a;
      else if(c.owner===oppIdx)entPow[d*2+1]+=a;
    }
    const ownCs=D.cards;
    for(let i=0;i<ownCs.length;i++){const c=ownCs[i];
      if(hasElse&&atkElsewhere(c)&&c.faceUp&&hasStays&&staysEntrenched(c)){
        const a=hasAtkOf?atkOf(c):0;
        for(let od=0;od<3;od++)if(od!==d){if(c.owner===p.idx)entPow[od*2]+=a;else if(c.owner===oppIdx)entPow[od*2+1]+=a}
      }
      if(!c.faceUp||!hasStays||!staysEntrenched(c))continue;
      const vts=hasVotesOn?votesOn(c):(c.votes||0);
      if(c.owner===p.idx)myEntV+=vts;
      else if(c.owner===oppIdx)oppEntV+=vts;
    }
  }
  s.push(myCorp/3,myReadyCorp/3,oppCorp/3,oppReadyCorp/3,myCorpSlots/3,oppCorpSlots/3);
  for(let i=0;i<6;i++)s.push(entPow[i]/10);
  s.push(myEntV/5,oppEntV/5);
  s.push(leadOpp?(leadOpp.money||0)/10:0,leadOpp?(leadOpp.hand?leadOpp.hand.length:0)/10:0,leadOpp?(leadOpp.deck?leadOpp.deck.length:0)/20:0,leadOpp?(leadOpp.classified?leadOpp.classified.length:0)/2:0);
  s.push(Math.max(-1,Math.min(1,(p.net||0)/3)),p.upHit?1:0,p.downHit?1:0,(p.skipDiscard||(typeof skipDiscardMod==='function'&&skipDiscardMod(p)))?1:0);
  const topD=p.deck&&p.deck.length?p.deck[p.deck.length-1]:null;
  s.push((topD&&(topD.__publicTop!=null||(topD.__knownTop!=null&&(topD.__knownTopBy==null||topD.__knownTopBy===p.idx))))?1:0);
  s.board=rlBoard(p);
  return s;
}
/* ---------- cf2 board view: one token per card VISIBLE to p (public or own information only) ----------
   s.board = {n, I:[card id | null = identity hidden], F: Float32Array(RL_BMAXT*RL_BTF)}; set by rlState, used only by "board" (cf2) nets.
   Token slots: 0..7 zone one-hot (own hand, own district card, opp district card, shop, own classified, opp classified, opp hand revealed to p,
   own deck+discard grouped by id) | 8..10 district | 11 faceUp | 12 identity hidden | 13 atk/5 | 14 votes/3 | 15 entrenched | 16 silenced
   | 17 copies/4 | 18 shop card affordable | 19 activated. RL_BT_VERSION=1. */
const RL_BT_VERSION=1,RL_BTF=20,RL_BMAXT=48;
function rlBoard(p){
  const I=[],F=new Float32Array(RL_BMAXT*RL_BTF);let n=0;
  const see=c=>c.owner===p.idx||(typeof canSee==='function'&&canSee(c,p.idx));
  const tok=(zone,id,copies)=>{if(n>=RL_BMAXT)return -1;const o=n*RL_BTF;F[o+zone]=1;F[o+17]=copies/4;I.push(id&&CARDS[id]?id:null);if(!id)F[o+12]=1;n++;return o};
  for(const c of p.hand)tok(0,c.id,1);
  for(let d=0;d<G.districts.length&&d<3;d++){for(const c of G.districts[d].cards){
    const mine=c.owner===p.idx,vis=c.faceUp||see(c),o=tok(mine?1:2,vis?c.id:null,1);if(o<0)continue;
    F[o+8+d]=1;F[o+11]=c.faceUp?1:0;
    if(c.faceUp){F[o+13]=(typeof atkOf==='function'&&isUnit(c)?atkOf(c):0)/5;F[o+14]=(typeof votesOn==='function'?votesOn(c):0)/3;
      F[o+15]=typeof staysEntrenched==='function'&&staysEntrenched(c)?1:0;F[o+16]=c.silenced?1:0;F[o+19]=c.activated?1:0}
  }}
  const shop=G.shop||[];for(let i=0;i<shop.length;i++){const id=shop[i];if(!id||!CARDS[id])continue;const o=tok(3,id,1);if(o>=0)F[o+18]=(CARDS[id].cost||0)<=p.money?1:0}
  for(const c of p.classified)tok(4,c.id,1);
  for(const q of G.players){if(q===p)continue;
    for(const c of q.classified)tok(5,see(c)?c.id:null,1);
    for(const c of q.hand)if(see(c))tok(6,c.id,1);
  }
  // own library: grouped by id and sorted, so the (hidden) draw order cannot reach the net
  const lib=new Map();for(const c of p.deck)lib.set(c.id,(lib.get(c.id)||0)+1);for(const c of p.discard)lib.set(c.id,(lib.get(c.id)||0)+1);
  for(const id of [...lib.keys()].sort())tok(7,id,lib.get(id));
  return {n,I,F};
}
const RL_SD=71,RL_AD=53; // options: 49 base + 4 synergy (A=43/49 weights are zero-padded on load)
const rlNum=v=>typeof v==='number'?v:(v!=null&&v!==''?2:0);
const _rlCardStatic=new Map();
function _rlStaticFor(id){
  let s=_rlCardStatic.get(id);if(s)return s;
  const d=CARDS[id],unit=d.atk!=null,fs=d.factions||[];
  s=[1,unit?1:0,rlNum(d.atk)/5,(d.cost||0)/6,(d.pop||0)/5,((d.rule&&d.rule.votes)||d.votes||0)/3,d.act?1:0];
  for(let i=0;i<RL_FACS.length;i++)s.push(fs.includes(RL_FACS[i])?1:0);
  if(G&&G.sim)_rlCardStatic.set(id,s);
  return s;
}
// card part (23)
function rlCardF(a,id,c,p){
  if(!id){for(let i=0;i<23;i++)a.push(0);return}
  const st=_rlStaticFor(id);for(let i=0;i<16;i++)a.push(st[i]);
  const unit=st[1]===1,inHand=!!(c&&p.hand.includes(c)),ip=c&&!inHand?inPlay(c):false;
  a.push(c?(c.owner===p.idx?1:-1):0,ip?1:0,inHand?1:0,ip?votesOn(c)/3:0,ip&&unit?atkOf(c)/5:0,ip&&staysEntrenched(c)?1:0,c&&c.faceUp?1:0);
}
// District part (8). `add` = Attack this option would add there.
function rlDistF(a,d,p,add){
  if(d==null||d<0||!G.districts[d]){for(let i=0;i<8;i++)a.push(0);return}
  let my,op,ctl,cp;
  if(_rlDSnap){[my,op,ctl,cp]=_rlDSnap[d]}
  else{my=power(d,p.idx);ctl=controller(d);cp=canPlayHere(p,d)?1:0;op=0;for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p){const pv=power(d,q.idx);if(pv>op)op=pv}}}
  a.push(1,my/10,op/10,(my-op)/5,ctl===p.idx?1:0,ctl!=null&&ctl!==p.idx?1:0,cp,(my+(add||0)-op)/5);
}
// Synergy part (4), from rl/data/synergy.json (rlSetSynergy); all 0 when the table is absent, the option has no card, or the card is hidden from p.
// [sum of pair interactions with p's OWN cards clipped to [-3,3], max positive, min negative, card base value]
function rlSynF(a,id,c,p){
  if(!_rlSyn||!id||(c&&c.owner!==p.idx&&!c.faceUp)){a.push(0,0,0,0);return}
  let owned=_rlDSnap&&_rlDSnap.owned;
  if(!owned||owned.p!==p){owned={p,ids:new Set(rlOwned(p).map(x=>x.id))};if(_rlDSnap)_rlDSnap.owned=owned}
  let sum=0,hi=0,lo=0;
  for(const o of owned.ids){const x=_rlSyn.pairs[id<o?id+'|'+o:o+'|'+id];if(x){sum+=x;if(x>hi)hi=x;if(x<lo)lo=x}}
  a.push(Math.max(-3,Math.min(3,sum)),hi,lo,_rlSyn.cards[id]||0);
}
// flags (6) + decision type (7) + vote context (5) + synergy (4) = 53
function rlOpt(type,p,{id=null,c=null,d=null,add=0,none=0,cls=0,yes=0,no=0,harm=0,optional=0,amt=null,voteF=null}={}){
  const a=[];rlCardF(a,id,c,p);rlDistF(a,d,p,add);a.push(none,cls,yes,no,harm,optional);
  for(let i=0;i<RL_TYPES.length;i++)a.push(RL_TYPES[i]===type?1:0);
  if(voteF){for(let i=0;i<5;i++)a.push(voteF[i]||0)}else{for(let i=0;i<5;i++)a.push(0)}
  rlSynF(a,id,c,p);
  return {id,a,d,c,amt};
}

/* ---------- card feature vector (replaces per-ID embeddings in "cardEnc" nets) ----------
   rlCardFeat(id) -> Float32Array(RL_CF), computed ONLY from CARDS[id] (stats, rule.abilities JSON, card text). No id/name/index.
   Vocabularies below are frozen (scanned once from CARDS on 2026-12-20); unknown values go to the `other` slot. RL_CF_VERSION=1.
   Layout (index -> meaning):
     0 unit | 1 atk/5 (numeric) | 2 atk variable ('*'/fn) | 3 atk is null (non-unit) | 4 cost/6 | 5 pop/5 (signed) | 6 votes/3
     7 has act | 8 entrenched (entX>0 or entrenched rule) | 9 entX/3 | 10 nFactions/3 | 11..19 RL_FACS one-hots
     20 starter | 21 token | 22 votesIf | 23 atkPlus | 24 entCost
     25..       verb counts (RL_CF_VERBS + other), each /3 clipped to 1
     then MAG   signed magnitudes (/5, clipped +-2) of ability `n` for verbs in RL_CF_MAGV: self block (who absent|me) then other-target block
     then triggers (RL_CF_TRIG + other) | owners (RL_CF_OWN + other) | who (RL_CF_WHO + other) | zones (RL_CF_ZONES + other) counts /3
     then structure keys (RL_CF_KEYS) counts /3 | _rlCardTags booleans (RL_CF_TAGS) | text keyword flags (RL_CF_TXT)
   -------------------------------------------------------------------------------------------------------------------- */
const RL_CF_VERSION=1;
const RL_CF_VERBS=['chooseOne','move','moveCorp','money','moveUnitOrCorp','toZone','atk','discardHand','corp','playAI','target','trigPE','trigAct','draw','control','entrench','deckToDiscard','purgeTop','killEach','removeVote','classifyTop','killAll','search','shuffleIn','votes','multiMove','silence','skipDiscard','play','byDistrict','destroyCorp','shopPile','againByPurge','manipulate','pop','buy','auction','refresh','forEachDistrict','killStrongest','cant','massZone','vp','choose','revealTop','untap','playShopTop','gainFaction','corpChoice','noTargetUnits','stealCorp'];
const RL_CF_MAGV=['money','pop','atk','votes','draw','vp','removeVote'];
const RL_CF_TRIG=['activate','myUnits','persistent','bought','phaseEnd','whenever','target','zone','buyCost','district','zoneAct','replace','allHere','lastD'];
const RL_CF_OWN=['any','me','opp','president'];
const RL_CF_WHO=['me','each','choose','lastOwner','opponents'];
const RL_CF_ZONES=['purge','discard','top','controller','classified','deck','play','hand','shop','mine','choose','activator'];
const RL_CF_KEYS=['tgt','if','mod','scope','may','must','pay','cant','notSelf','reuse','anyZone','until','event','notCleanup','distinct','cmp','count','redirect','force','options','copy','each','all'];
const RL_CF_TAGS=['corp','disrupt','manip','playTop','atkBuff','ent','move','enter','draw','playHand','discardTrig','skipDiscard','moneySink','costHigh','selfKillPurge','handDiscard','count3','ctlCare','mover','extraBuy','moneyGain','discardScale','pileDiscard','giveOppAI','oppPopHurt','needPres','needNotPres','careFac'];
const RL_CF_TXT=[/kill/i,/purge/i,/silenc/i,/draw/i,/gain|\+\d/i,/lose|−|-\d/i,/control/i,/move/i,/discard/i,/shuffle/i,/vote/i,/popularity/i,/money|\$/i,/corporation/i,/opponent|each other|target player/i,/unit/i,/district/i,/president/i,/shop/i,/entrench/i];
const RL_CF=25+(RL_CF_VERBS.length+1)+2*RL_CF_MAGV.length+(RL_CF_TRIG.length+1)+(RL_CF_OWN.length+1)+(RL_CF_WHO.length+1)+(RL_CF_ZONES.length+1)+RL_CF_KEYS.length+RL_CF_TAGS.length+RL_CF_TXT.length;
const _rlCardFeatCache=new Map();
function _rlCfIdx(list,v){const i=list.indexOf(v);return i<0?list.length:i}
function rlCardFeat(id){
  let f=_rlCardFeatCache.get(id);if(f)return f;
  f=new Float32Array(RL_CF);const d=CARDS[id];if(!d){_rlCardFeatCache.set(id,f);return f}
  const r=d.rule||{},fs=d.factions||[];
  const atkNum=typeof d.atk==='number';
  f[0]=d.atk!=null?1:0;f[1]=atkNum?d.atk/5:0;f[2]=(d.atk!=null&&!atkNum)?1:0;f[3]=d.atk==null?1:0;f[4]=(d.cost||0)/6;f[5]=(d.pop||0)/5;
  f[6]=(r.votes||d.votes||0)/3;f[7]=d.act?1:0;f[8]=(r.entX||r.entrenched||d.entrenched)?1:0;f[9]=(typeof r.entX==='number'?r.entX:0)/3;f[10]=fs.length/3;
  for(let i=0;i<RL_FACS.length;i++)f[11+i]=fs.includes(RL_FACS[i])?1:0;
  f[20]=d.starter?1:0;f[21]=d.token?1:0;f[22]=r.votesIf?1:0;f[23]=r.atkPlus?1:0;f[24]=r.entCost?1:0;
  const oV=25,nV=RL_CF_VERBS.length+1,oM=oV+nV,nM=RL_CF_MAGV.length,oT=oM+2*nM,oO=oT+RL_CF_TRIG.length+1,oW=oO+RL_CF_OWN.length+1,oZ=oW+RL_CF_WHO.length+1,oK=oZ+RL_CF_ZONES.length+1,oG=oK+RL_CF_KEYS.length,oX=oG+RL_CF_TAGS.length;
  const add=(base,list,v,amt)=>{f[base+_rlCfIdx(list,v)]+=amt};
  const walk=(x)=>{
    if(Array.isArray(x)){for(let i=0;i<x.length;i++)walk(x[i]);return}
    if(!x||typeof x!=='object')return;
    for(const k in x){const v=x[k];
      const ki=RL_CF_KEYS.indexOf(k);if(ki>=0)f[oK+ki]+=1/3;
      if(k==='a'&&typeof v==='string'){add(oV,RL_CF_VERBS,v,1/3);
        const mi=RL_CF_MAGV.indexOf(v);if(mi>=0&&typeof x.n==='number'){const self=x.who==null||x.who==='me';f[oM+(self?0:nM)+mi]+=x.n/5}}
      else if(k==='on'&&typeof v==='string')add(oT,RL_CF_TRIG,v,1/3);
      else if(k==='owner'&&typeof v==='string')add(oO,RL_CF_OWN,v,1/3);
      else if(k==='who'&&typeof v==='string')add(oW,RL_CF_WHO,v,1/3);
      else if(k==='zone'||k==='from'||k==='to'||k==='zones'){const zs=Array.isArray(v)?v:[v];for(const z of zs)if(typeof z==='string')add(oZ,RL_CF_ZONES,z,1/3)}
      if(v&&typeof v==='object')walk(v)}
  };
  walk(r.abilities||[]);
  for(let i=oV;i<oM;i++)if(f[i]>1)f[i]=1;
  for(let i=oM;i<oT;i++)f[i]=Math.max(-2,Math.min(2,f[i]));
  for(let i=oT;i<oG;i++)if(f[i]>1)f[i]=1;
  const tg=_rlCardTags(d);
  if(tg)for(let i=0;i<RL_CF_TAGS.length;i++)f[oG+i]=tg[RL_CF_TAGS[i]]?1:0;
  const txt=String(d.auto||'');
  for(let i=0;i<RL_CF_TXT.length;i++)f[oX+i]=RL_CF_TXT[i].test(txt)?1:0;
  _rlCardFeatCache.set(id,f);return f;
}
// flat Float32Array [(ids.length+1)*RL_CF]; row 0 = zeros (no card), row k = feat of ids[k-1]
function rlCardFeatTable(ids){const t=new Float32Array((ids.length+1)*RL_CF);for(let k=0;k<ids.length;k++)t.set(rlCardFeat(ids[k]),(k+1)*RL_CF);return t}

/* ---------- the network ---------- */
function rlLoad(w){
  if(!w||!w.dims)return null;const {E,H,H2}=w.dims;const oldS=w.dims.S,oldA=w.dims.A;
  if((oldS!==RL_SD&&oldS!==48)||(oldA!==RL_AD&&oldA!==49&&oldA!==43))return null;
  if(w.board)return _rlLoadBoard(w);
  const S=RL_SD,A=RL_AD,IN=S+A+E;const n={...w.dims,S,A,cards:w.cards,ix:new Map(w.cards.map((id,i)=>[id,i+1]))};
  let W1;
  if(oldS===S&&oldA===A){W1=Float32Array.from(w.W1)}
  else{
    const oldIN=oldS+oldA+E,raw=w.W1;W1=new Float32Array(H*IN);
    for(let h=0;h<H;h++){const so=h*oldIN,dn=h*IN;
      for(let i=0;i<oldS;i++)W1[dn+i]=raw[so+i];
      for(let i=0;i<oldA;i++)W1[dn+S+i]=raw[so+oldS+i];
      for(let e=0;e<E;e++)W1[dn+S+A+e]=raw[so+oldS+oldA+e]}
  }
  const b1=Float32Array.from(w.b1);
  n.W1=W1;n.b1=b1;n.W2=Float32Array.from(w.W2);n.b2=Float32Array.from(w.b2);n.w3=Float32Array.from(w.w3);n.b3=w.b3[0];n.IN=IN;
  if(w.cardEnc){
    const ce=w.cardEnc;if(ce.cf!==RL_CF||ce.version!==RL_CF_VERSION)return null;
    n.cardEnc={Wa:Float32Array.from(ce.Wa),ba:Float32Array.from(ce.ba),Wb:Float32Array.from(ce.Wb),bb:Float32Array.from(ce.bb),hid:ce.ba.length,nullEmb:Float32Array.from(ce.nullEmb||new Array(E).fill(0))};
    rlRebuildCardTable(n);
  }else{
    const emb=Float32Array.from(w.emb);
    // project every card's embedding through the first layer once
    const nc=w.cards.length+1;n.ep=new Float32Array(nc*H);
    for(let k=0;k<nc;k++)for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*emb[k*E+e];n.ep[k*H+h]=t}
  }
  if(w.V1&&w.vb1&&w.v2&&w.vb2){
    n.VH=w.vb1.length;n.vb1=Float32Array.from(w.vb1);n.v2=Float32Array.from(w.v2);n.vb2=w.vb2[0];
    if(oldS===S){n.V1=Float32Array.from(w.V1)}
    else{const rawV=w.V1,V1=new Float32Array(n.VH*S);for(let h=0;h<n.VH;h++){const so=h*oldS,dn=h*S;for(let i=0;i<oldS;i++)V1[dn+i]=rawV[so+i]}n.V1=V1}
  }
  n.wpaPriors=(w.meta&&w.meta.wpaPriors)||null;
  n.bestGene=(w.meta&&w.meta.bestGene&&w.meta.bestGene.apply)?w.meta.bestGene:null;
  n.IN=IN;return n;
}
// Note: rl/model.py also defines a training-only auxiliary `vp_head` (vp_margin / 12); JS inference ignores it while keeping exact parity on policy logits & rlValue.
// (Re)build n.cards / n.ix / n.ep of a cardEnc net from the CURRENT CARDS (call again after editing CARDS at runtime; clearCache drops cached features).
function rlRebuildCardTable(n,clearCache){
  if(clearCache)_rlCardFeatCache.clear();
  const ce=n.cardEnc,H=n.H,E=n.E,S=n.S,A=n.A,IN=n.IN,W1=n.W1,hid=ce.hid,ids=rlCardList(),nc=ids.length+1;
  n.cards=ids;n.ix=new Map(ids.map((id,i)=>[id,i+1]));n.ep=new Float32Array(nc*H);
  if(n.board){n.bpt=new Float64Array(nc*n.board.D);n.bpq=new Float64Array(nc*n.board.D)}
  const hv=new Float32Array(hid),ev=new Float32Array(E);
  for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*ce.nullEmb[e];n.ep[h]=t}
  for(let k=1;k<nc;k++){const cf=rlCardFeat(ids[k-1]);
    for(let j=0;j<hid;j++){let t=ce.ba[j];const o=j*RL_CF;for(let i=0;i<RL_CF;i++)t+=ce.Wa[o+i]*cf[i];hv[j]=t>0?t:0}
    for(let e=0;e<E;e++){let t=ce.bb[e];const o=e*hid;for(let j=0;j<hid;j++)t+=ce.Wb[o+j]*hv[j];ev[e]=t}
    for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*ev[e];n.ep[k*H+h]=t}
    if(n.board)_rlBoardCard(n,k,ev);}
  if(n.board)_rlBoardCard(n,0,ce.nullEmb);
  return n;
}
function rlValue(net,s){
  if(!net||!net.V1)return 0;
  if(net.board)return _rlValueB(net,s);
  const {S,VH,V1,vb1,v2,vb2}=net;let out=vb2;
  for(let h=0;h<VH;h++){let t=vb1[h];const o=h*S;for(let i=0;i<S;i++)t+=V1[o+i]*s[i];if(t>0)out+=v2[h]*t}
  return out;
}
const rlWP=(net,s)=>Math.max(0,Math.min(1,0.5*(1+Math.max(-1,Math.min(1,rlValue(net,s))))));
let _rlBase=null,_rlH1=null,_rlProjS=null;
/* ---------- cf2 ("board") nets: set encoder over s.board, option->board cross-attention, column-wise sparse trunk ---------- */
function _rlLoadBoard(w){
  const {S,A,E,H,H2,VH}=w.dims,b=w.board,D=b.D;
  if(S!==RL_SD||A!==RL_AD||!w.cardEnc||b.version!==RL_BT_VERSION||b.TF!==RL_BTF)return null;
  const ce=w.cardEnc;if(ce.cf!==RL_CF||ce.version!==RL_CF_VERSION)return null;
  const F=a=>Float32Array.from(a),IN=S+A+E+3*D;
  const n={...w.dims,arch:w.arch,cards:w.cards,ix:null,IN};
  n.W1=F(w.W1);n.b1=F(w.b1);n.b2=F(w.b2);n.w3=F(w.w3);n.b3=w.b3[0];
  // transposed copies: inputs that are zero are skipped, one column per non-zero input
  const tr=(src,rows,cols)=>{const o=new Float32Array(rows*cols);for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)o[c*rows+r]=src[r*cols+c];return o};
  n.W1T=tr(n.W1,H,IN);n.W2T=tr(F(w.W2),H2,H);
  n.V1=F(w.V1);n.V1T=tr(n.V1,VH,S+2*D);n.vb1=F(w.vb1);n.v2=F(w.v2);n.vb2=w.vb2[0];
  n.board={D,nh:b.heads,FF:b.FF,maxT:b.maxT};
  for(const k of ['Wt','bt','Wq','Wk','Wv','Wo','F1','f1','F2','f2','Cq','cq','Ck','Cv'])n.board[k]=F(b[k]);
  n.cardEnc={Wa:F(ce.Wa),ba:F(ce.ba),Wb:F(ce.Wb),bb:F(ce.bb),hid:ce.ba.length,nullEmb:F(ce.nullEmb)};
  rlRebuildCardTable(n);
  n.wpaPriors=(w.meta&&w.meta.wpaPriors)||null;
  n.bestGene=(w.meta&&w.meta.bestGene&&w.meta.bestGene.apply)?w.meta.bestGene:null;
  return n;
}
// per-card part of the token embedding and of the cross-attention query
function _rlBoardCard(n,k,ev){
  const b=n.board,D=b.D,E=n.E,A=n.A,tin=E+RL_BTF,qin=A+E;
  for(let d=0;d<D;d++){let t=b.bt[d],q=b.cq[d];for(let e=0;e<E;e++){t+=b.Wt[d*tin+e]*ev[e];q+=b.Cq[d*qin+A+e]*ev[e]}n.bpt[k*D+d]=t;n.bpq[k*D+d]=q}
}
// y[t] = M[rows x cols] x[t] for t<T (no bias), four rows at a time (rows is a multiple of 4)
function _rlMM(M,rows,cols,x,T,y){
  for(let r=0;r<rows;r+=4){const m0=r*cols,m1=m0+cols,m2=m1+cols,m3=m2+cols;
    for(let t=0;t<T;t++){const xo=t*cols;let v0=0,v1=0,v2=0,v3=0;
      for(let c=0;c<cols;c++){const a=x[xo+c];v0+=M[m0+c]*a;v1+=M[m1+c]*a;v2+=M[m2+c]*a;v3+=M[m3+c]*a}
      const yo=t*rows+r;y[yo]=v0;y[yo+1]=v1;y[yo+2]=v2;y[yo+3]=v3}}
}
// multi-head attention of one query over T keys: out[oo..oo+D) = concat_h sum_t softmax(q_h.k_th/sqrt(dk)) v_th
let _rlAttW=new Float64Array(RL_BMAXT);
function _rlAtt(q,qo,K,V,T,D,nh,out,oo){
  const dk=D/nh,sc=1/Math.sqrt(dk),w=_rlAttW;
  for(let h=0;h<nh;h++){const a=h*dk;let mx=-Infinity;
    for(let t=0;t<T;t++){let v=0;const ko=t*D+a;for(let i=0;i<dk;i++)v+=q[qo+a+i]*K[ko+i];v*=sc;w[t]=v;if(v>mx)mx=v}
    let tot=0;for(let t=0;t<T;t++){const e=Math.exp(w[t]-mx);w[t]=e;tot+=e}
    for(let i=0;i<dk;i++)out[oo+a+i]=0;
    for(let t=0;t<T;t++){const p=w[t]/tot,vo=t*D+a;for(let i=0;i<dk;i++)out[oo+a+i]+=p*V[vo+i]}
  }
}
// Encode s.board once per (net, state): pooled [mean;max] and the cross-attention keys/values.
function _rlEncodeBoard(net,s){
  if(s._bn===net)return s._be;
  const b=net.board,D=b.D,E=net.E,bd=s.board,T=bd?Math.min(bd.n,RL_BMAXT):0,pooled=new Float64Array(2*D),enc={T,pooled,K:null,V:null};
  if(T){
    const tin=E+RL_BTF,h0=new Float64Array(T*D),Fm=bd.F;
    for(let t=0;t<T;t++){const id=bd.I[t],k=id?(net.ix.get(id)||0):0,o=t*D;
      for(let d=0;d<D;d++)h0[o+d]=net.bpt[k*D+d];
      for(let j=0;j<RL_BTF;j++){const v=Fm[t*RL_BTF+j];if(v)for(let d=0;d<D;d++)h0[o+d]+=b.Wt[d*tin+E+j]*v}
      for(let d=0;d<D;d++)if(h0[o+d]<0)h0[o+d]=0}
    const Q=new Float64Array(T*D),K=new Float64Array(T*D),V=new Float64Array(T*D),O=new Float64Array(T*D),h1=new Float64Array(T*D);
    _rlMM(b.Wq,D,D,h0,T,Q);_rlMM(b.Wk,D,D,h0,T,K);_rlMM(b.Wv,D,D,h0,T,V);
    for(let t=0;t<T;t++)_rlAtt(Q,t*D,K,V,T,D,b.nh,O,t*D);
    _rlMM(b.Wo,D,D,O,T,h1);for(let i=0;i<T*D;i++)h1[i]+=h0[i];
    const FF=b.FF,u=new Float64Array(T*FF),h2=new Float64Array(T*D);
    _rlMM(b.F1,FF,D,h1,T,u);for(let t=0;t<T;t++)for(let f=0;f<FF;f++){const v=u[t*FF+f]+b.f1[f];u[t*FF+f]=v>0?v:0}
    _rlMM(b.F2,D,FF,u,T,h2);
    for(let t=0;t<T;t++)for(let d=0;d<D;d++){const i=t*D+d,v=h2[i]+h1[i]+b.f2[d];h2[i]=v;pooled[d]+=v/T;if(t===0||v>pooled[D+d])pooled[D+d]=v}
    enc.K=new Float64Array(T*D);enc.V=new Float64Array(T*D);_rlMM(b.Ck,D,D,h2,T,enc.K);_rlMM(b.Cv,D,D,h2,T,enc.V);
  }
  s._bn=net;s._be=enc;return enc;
}
// acc[0..n) += sum_c val[c] * column idx[c] of a transposed matrix (n even), four columns at a time
function _rlCols(acc,M,n,idx,val,cnt){
  let c=0;
  for(;c+3<cnt;c+=4){const o0=idx[c]*n,o1=idx[c+1]*n,o2=idx[c+2]*n,o3=idx[c+3]*n,x0=val[c],x1=val[c+1],x2=val[c+2],x3=val[c+3];
    for(let h=0;h<n;h+=2){acc[h]+=M[o0+h]*x0+M[o1+h]*x1+M[o2+h]*x2+M[o3+h]*x3;acc[h+1]+=M[o0+h+1]*x0+M[o1+h+1]*x1+M[o2+h+1]*x2+M[o3+h+1]*x3}}
  for(;c<cnt;c++){const o=idx[c]*n,x=val[c];for(let h=0;h<n;h++)acc[h]+=M[o+h]*x}
}
const _rlIx=new Int32Array(1024),_rlXv=new Float64Array(1024);
// the scratch list of positive entries (ReLU) of x[0..n)
function _rlPos(x,n){let cnt=0;for(let i=0;i<n;i++){const v=x[i];if(v>0){_rlIx[cnt]=i;_rlXv[cnt]=v;cnt++}}return cnt}
// append the non-zero entries of x[0..n) as (column offset+i, value) to the scratch list
function _rlNz(x,n,offset,cnt){for(let i=0;i<n;i++){const v=x[i];if(v){_rlIx[cnt]=offset+i;_rlXv[cnt]=v;cnt++}}return cnt}
function _rlValueB(net,s){
  const {S,VH,V1T,vb1,v2,vb2}=net,en=_rlEncodeBoard(net,s),acc=Float64Array.from(vb1),p=en.pooled;
  _rlCols(acc,V1T,VH,_rlIx,_rlXv,_rlNz(p,p.length,S,_rlNz(s,S,0,0)));
  let out=vb2;for(let h=0;h<VH;h++){const t=acc[h];if(t>0)out+=v2[h]*t}
  return out;
}
function _rlLogitsB(net,s,opts){
  const {S,A,E,H,H2,W1T,W2T,b1,b2,w3,b3,ep,ix,bpq}=net,b=net.board,D=b.D,nh=b.nh,Cq=b.Cq,qin=A+E;
  const en=_rlEncodeBoard(net,s),T=en.T,po=S+A+E,co=po+2*D;
  const base=Float64Array.from(b1),acc=new Float64Array(H),t2=new Float64Array(H2),q=new Float64Array(D),cr=new Float64Array(D);
  _rlCols(base,W1T,H,_rlIx,_rlXv,_rlNz(en.pooled,2*D,po,_rlNz(s,S,0,0)));
  const out=new Array(opts.length);
  for(let idx=0;idx<opts.length;idx++){const op=opts[idx],a=op.a,k=op.id?(ix.get(op.id)||0):0,ek=k*H;
    for(let h=0;h<H;h++)acc[h]=base[h]+ep[ek+h];
    let cnt=_rlNz(a,A,S,0);
    if(T){
      for(let d=0;d<D;d++)q[d]=bpq[k*D+d];
      for(let c=0;c<cnt;c++){const i=_rlIx[c]-S,av=_rlXv[c];for(let d=0;d<D;d++)q[d]+=Cq[d*qin+i]*av}
      _rlAtt(q,0,en.K,en.V,T,D,nh,cr,0);cnt=_rlNz(cr,D,co,cnt);
    }
    _rlCols(acc,W1T,H,_rlIx,_rlXv,cnt);
    for(let j=0;j<H2;j++)t2[j]=b2[j];
    _rlCols(t2,W2T,H2,_rlIx,_rlXv,_rlPos(acc,H));
    let z=b3;for(let j=0;j<H2;j++){const t=t2[j];if(t>0)z+=w3[j]*t}
    out[idx]=z}
  return out;
}
function rlLogits(net,s,opts){
  if(net.board)return _rlLogitsB(net,s,opts);
  const {S,A,H,H2,IN,W1,b1,W2,b2,w3,b3,ep,ix}=net;
  if(!_rlBase||_rlBase.length!==H){_rlBase=new Float32Array(H);_rlH1=new Float32Array(H)}
  const base=_rlBase,h1=_rlH1;
  for(let h=0;h<H;h++){let t=b1[h];const o=h*IN;for(let i=0;i<S;i++)t+=W1[o+i]*s[i];base[h]=t}
  const out=new Array(opts.length);
  for(let idx=0;idx<opts.length;idx++){const op=opts[idx],a=op.a,k=op.id?(ix.get(op.id)||0):0,ek=k*H;
    for(let h=0;h<H;h++){let t=base[h]+ep[ek+h];const o=h*IN+S;for(let i=0;i<A;i++){const av=a[i];if(av)t+=W1[o+i]*av}h1[h]=t>0?t:0}
    let z=b3;for(let j=0;j<H2;j++){let t=b2[j];const o=j*H;for(let h=0;h<H;h++)t+=W2[o+h]*h1[h];if(t>0)z+=w3[j]*t}
    out[idx]=z}
  return out;
}
const _rlRuleTags=new WeakMap();
function _rlCardTags(cd){
  const r=cd&&cd.rule;if(!r||!r.abilities)return null;
  let t=_rlRuleTags.get(r);
  if(t===undefined){
    const abs=r.abilities,js=JSON.stringify(abs);
    t={
      corp:/corp/i.test(js),
      disrupt:/"a":"(toZone|kill|purge|move|silence|control|removeVote|moveVotes|destroyCorp|unentrench|swap)"/.test(js),
      manip:/"a":"manipulate"/.test(js),
      playTop:/"a":"play"[^}]*"zones":\[[^\]]*"top"/.test(js)||/"a":"playTop"/.test(js),
      atkBuff:/"stat":"atk"/.test(js),
      ent:!!(r.entrenched||r.entX||/entX|entrenched/.test(js)),
      move:/"a":"move"/.test(js),
      enter:/"a":"byDistrict"/.test(js)||abs.some(a=>(a.on==='enter')||(a.on==='zone'&&Array.isArray(a.to)&&a.to.includes('play'))),
      draw:/"to":"hand"|"a":"draw"/.test(js),
      playHand:/"a":"play"[^}]*"zones":\[[^\]]*"hand"/.test(js),
      discardTrig:/"to":"discard"/.test(js)||abs.some(a=>a.on==='discard'||a.on==='discardOrPurge'||(a.on==='zone'&&Array.isArray(a.to)&&a.to.includes('discard'))),
      skipDiscard:/skipDiscard/.test(js),
      moneySink:/"pay":\{[^}]*"money"/.test(js),
      costHigh:(cd.cost||0)>=3,
      selfKillPurge:/"owner":"me"/.test(js)&&(/"a":"(kill|purge)"/.test(js)||/"to":"(discard|purge)"/.test(js)),
      handDiscard:/"from":"hand"[^}]*"to":"discard"|"a":"discard"/.test(js),
      count3:/hereUnits.*3|exact.*3|3 units|===3/i.test(js),
      ctlCare:/here\.ctl|\bctl\b/i.test(js),
      mover:/"a":"(move|moveZone|toZone)"/.test(js),
      extraBuy:/"a":"buy"|from":"shop"/.test(js),
      moneyGain:/"res":"money"/.test(js),
      discardScale:/discard.*(N|cnt|length)|zones":\[[^\]]*"discard"/.test(js),
      pileDiscard:/"from":"(deck|hand|top)"[^}]*"to":"discard"|"a":"manipulate"/.test(js),
      giveOppAI:/"a":"createCard"[^}]*("who":"(opponents|each)"|"id":"ai")/.test(js)&&/"who":"(opponents|each)"/.test(js),
      oppPopHurt:/"res":"pop"[^}]*("who":"(opponents|each)"|"give":true)/.test(js),
      needPres:/"if":"president"/.test(js),
      needNotPres:r.votesIf==='notPresident'||r.entrenched==='notPresident'||/"owner":"president"/.test(js)||/"if":"notPresident"/.test(js),
      careFac:(js.match(/"faction":"(Progressive|Fascist|Foreigner|Corporate|Conspiracy|Citizen)"/)||[])[1]||null
    };
    _rlRuleTags.set(r,t);
  }
  return t;
}
const _rlHasCorpAb=cd=>{const t=_rlCardTags(cd);return !!(t&&t.corp)};
// Extra-variable & behavioral gene adjustment applied during 10% probe rollouts (and optional evolved inference).
function _rlExtraCtx(p){
  const VW=rlVW();let maxOpp=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p&&q.vp>maxOpp)maxOpp=q.vp}
  const urgent=maxOpp/VW>=0.65?1:0;
  let myCtl=0,oppMaxCtl=0;const ctlCounts=G.players.map(()=>0);
  const snap=_rlDSnap;
  if(snap){for(let d=0;d<snap.length;d++){const c=snap[d][2];if(c!=null)ctlCounts[c]++}}
  else if(typeof controller==='function'){for(let d=0;d<G.districts.length;d++){const c=controller(d);if(c!=null)ctlCounts[c]++}}
  myCtl=ctlCounts[p.idx]||0;for(let i=0;i<ctlCounts.length;i++)if(i!==p.idx&&ctlCounts[i]>oppMaxCtl)oppMaxCtl=ctlCounts[i];
  const facOwned={},topFacs=new Set(),ownedSet=new Set();
  const addFac=(cs)=>{for(let i=0;i<cs.length;i++){ownedSet.add(cs[i].id);const fs=(CARDS[cs[i].id]&&CARDS[cs[i].id].factions)||[];for(let j=0;j<fs.length;j++)facOwned[fs[j]]=(facOwned[fs[j]]||0)+1}};
  addFac(p.deck);addFac(p.discard);addFac(p.hand);addFac(p.classified);
  for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let i=0;i<cs.length;i++)if(cs[i].owner===p.idx){ownedSet.add(cs[i].id);const fs=(CARDS[cs[i].id]&&CARDS[cs[i].id].factions)||[];for(let j=0;j<fs.length;j++)facOwned[fs[j]]=(facOwned[fs[j]]||0)+1}}
  const topDeck=p.deck.slice(-5);
  for(let i=0;i<topDeck.length;i++){const fs=(CARDS[topDeck[i].id]&&CARDS[topDeck[i].id].factions)||[];for(let j=0;j<fs.length;j++)topFacs.add(fs[j])}
  let oppBuyAtk=0,oppBuyVotes=0,oppBuyDisrupt=0,oppLowPopVotes=0;
  const countOpp=(c)=>{const cd=CARDS[c.id];if(!cd)return;if(typeof _rlCardTags==='function'){const ct=_rlCardTags(cd);if(ct&&ct.disrupt)oppBuyDisrupt++}if(typeof STARTER_IDS!=='undefined'&&STARTER_IDS.includes(c.id))return;oppBuyAtk+=typeof cd.atk==='number'?cd.atk:0;oppBuyVotes+=(cd.rule&&cd.rule.votes)||0};
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q===p)continue;for(let j=0;j<q.discard.length;j++)countOpp(q.discard[j])}
  for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let i=0;i<cs.length;i++)if(cs[i].faceUp&&cs[i].owner!==p.idx)countOpp(cs[i])}
  let bestPlus2=0,bestNow=0,bestHoldVal=0,needHoldCash=0;
  const shopPool=G.shop.slice();
  for(let d=0;d<G.districts.length;d++){const D=G.districts[d];if(D.policy&&D.policy.holdShop===2&&!D.policy.freeShop&&controller(d)===p.idx&&D.slot)shopPool.push(...D.slot)}
  const maxCash=p.money+p.hand.length;
  for(let i=0;i<shopPool.length;i++){const cd=CARDS[shopPool[i]];if(!cd)continue;const tg=_rlCardTags(cd);
    const nv=((cd.rule&&cd.rule.votes)||0)*1.6+(typeof cd.atk==='number'?cd.atk:0)*0.7+(tg&&(tg.draw||tg.corp||tg.extraBuy)?0.85:0);
    if(cd.cost<=p.money)bestNow=Math.max(bestNow,nv);
    if(cd.cost<=p.money+2)bestPlus2=Math.max(bestPlus2,nv);
    if(cd.cost>p.money&&cd.cost<=maxCash&&nv>bestHoldVal){bestHoldVal=nv;needHoldCash=cd.cost-p.money}
  }
  const shopUnlockGain=Math.max(0,bestHoldVal-bestNow);
  let myBoardVotes=0,oppMaxVotes=0,myBoardAtk=0,oppMaxBoardAtk=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];let pv=0,pa=0;for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let j=0;j<cs.length;j++)if(cs[j].owner===q.idx&&cs[j].faceUp){pv+=typeof votesOn==='function'?votesOn(cs[j]):0;if(typeof isUnit==='function'&&isUnit(cs[j])&&typeof atkOf==='function')pa+=atkOf(cs[j])}}if(q===p){myBoardVotes=pv;myBoardAtk=pa}else{if(pv>oppMaxVotes)oppMaxVotes=pv;if(pa>oppMaxBoardAtk)oppMaxBoardAtk=pa;if(q.pop<=-4&&(pv>=2||oppBuyVotes>=3))oppLowPopVotes=1}}
  const polLimit=G.districts.some(D=>D.policy&&(D.policy.onePerTurn||D.policy.noPlay))?1:0;
  const polFacs=new Set();
  for(let d=0;d<G.districts.length;d++){const P=G.districts[d].policy||{};if(P.playAtk==='Progressive')polFacs.add('Progressive');if(P.corpCash)polFacs.add('Corporate');if(P.foreignEntrench)polFacs.add('Foreigner');if(P.fascistPurge)polFacs.add('Fascist');if(P.addConspiracy)polFacs.add('Conspiracy')}
  const presClose=Math.abs(myBoardVotes-oppMaxVotes)<=2?1:0;
  const ownedTags={corp:0,manip:0,playTop:0,atkBuff:0,ent:0,move:0,enter:0,draw:0,playHand:0,discardTrig:0,skipDiscard:0,moneySink:0,costHigh:0,selfKillPurge:0,handDiscard:0,count3:0,ctlCare:0,mover:0,extraBuy:0,moneyGain:0,discardScale:0,pileDiscard:0,needPres:0,needNotPres:0};
  ownedSet.forEach(cid=>{const tg=_rlCardTags(CARDS[cid]);if(!tg)return;for(const k in ownedTags)if(tg[k])ownedTags[k]++});
  const deckSize=p.deck.length+p.discard.length+p.hand.length+p.classified.length,remDeck=p.deck.length;
  const iAmPres=G.president===p.idx?1:0,presP=G.players[G.president]||null;
  let presHasCorps=0,presHasEnt=0,presBoardVotes=0,presBoardAtk=0;
  if(presP){
    for(let d=0;d<G.districts.length;d++){const D=G.districts[d];
      for(let j=0;j<(D.corps||[]).length;j++)if(D.corps[j].owner===presP.idx)presHasCorps++;
      for(let j=0;j<D.cards.length;j++){const c=D.cards[j];if(c.owner===presP.idx&&c.faceUp){presBoardVotes+=typeof votesOn==='function'?votesOn(c):0;if(typeof isUnit==='function'&&isUnit(c)){if(typeof atkOf==='function')presBoardAtk+=atkOf(c);if(typeof staysEntrenched==='function'&&staysEntrenched(c))presHasEnt++}}}}
  }
  const oppLayD=[0,0,0];let oppLayTot=0,oppLayAtk=0,oppVoteFist=0,oppVotePres=0,oppVoteN=0;
  let oppClsHolding=0,oppClsLaid=0,oppClsRev=0,oppClsRevAtk=0,oppClsRevDisrupt=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q===p)continue;
    oppClsHolding+=q.classified.length;
    const op=typeof oppPat==='function'?oppPat(q.idx):(G.oppPat&&G.oppPat[q.idx]);if(!op)continue;
    for(let d=0;d<3;d++)oppLayD[d]+=(op.layD&&op.layD[d])||0;
    oppLayTot+=op.layTot||0;oppLayAtk+=op.layAtk||0;
    oppClsLaid+=op.clsLaid||0;oppClsRev+=op.clsRev||0;oppClsRevAtk+=op.clsRevAtk||0;oppClsRevDisrupt+=op.clsRevDisrupt||0;
    oppVoteFist+=op.voteFist||0;oppVotePres+=op.votePres||0;oppVoteN+=op.voteN||0;
  }
  const oppLayShare=oppLayTot?[oppLayD[0]/oppLayTot,oppLayD[1]/oppLayTot,oppLayD[2]/oppLayTot]:[0.33,0.33,0.33];
  const oppAtkRate=oppLayTot?oppLayAtk/oppLayTot:0.5;
  const oppPresRatio=(oppVoteN>0&&oppVoteFist>0)?oppVotePres/oppVoteFist:0.5;
  const oppClsAtkRate=oppClsRev>0?oppClsRevAtk/oppClsRev:0;
  const oppClsDisruptRate=oppClsRev>0?oppClsRevDisrupt/oppClsRev:0;
  return {VW,maxOpp,urgent,myCtl,oppMaxCtl,facOwned,ownedSet,ownedTags,topFacs,oppBuyAtk,oppBuyVotes,oppBuyDisrupt,oppLowPopVotes,polLimit,polFacs,myBoardAtk,oppMaxBoardAtk,myBoardVotes,oppMaxVotes,presClose,deckSize,remDeck,extraDrawMoney:Math.max(0,bestPlus2-bestNow),shopUnlockGain,needHoldCash,
    iAmPres,presHasCorps,presHasEnt,presBoardVotes,presBoardAtk,oppLayShare,oppLayTot,oppAtkRate,oppPresRatio,oppVoteN,oppClsHolding,oppClsLaid,oppClsRev,oppClsAtkRate,oppClsDisruptRate};
}
function _rlProjectWP(net,s,p,type,op,ctx){
  if(!net||!net.V1)return 0.5;
  if(!_rlProjS||_rlProjS.length!==s.length)_rlProjS=new Float32Array(s.length);
  const ps=_rlProjS;for(let i=0;i<s.length;i++)ps[i]=s[i];
  ps.board=s.board;ps._bn=s._bn;ps._be=s._be;
  const a=op.a,cd=op.id?CARDS[op.id]:null;
  if(type==='lay'){
    if(a[31]===1){ps[2]+=p.hand.length/10}
    else{
      ps[5]=Math.max(0,ps[5]-0.1);
      if(a[32]===1)ps[7]=Math.min(1,ps[7]+0.5);
      else if(op.d!=null&&op.d>=0&&op.d<3){
        const base=16+op.d*7;
        const atk=cd&&typeof cd.atk==='number'?cd.atk:0,vts=(cd&&cd.rule&&cd.rule.votes)||0;
        ps[base]+=atk/10;ps[base+4]+=vts/5;ps[base+6]+=0.2;ps[37]+=vts/5;
        if(ps[base]>ps[base+1]){ps[base+2]=1;ps[base+3]=0}
      }
    }
  }else if(type==='buy'&&cd&&a[31]!==1){
    ps[2]=Math.max(0,ps[2]-(cd.cost||0)/10);ps[8]+=1/30;
    if((cd.factions||[]).includes('Foreigner'))ps[6]+=0.05;else ps[4]+=0.05;
  }
  return rlWP(net,ps);
}
function _rlGeneAdjust(p,type,opts,z,gene,s,net){
  const ctx=gene.extra?_rlExtraCtx(p):null;
  const wp0=(ctx&&gene.sfSearch&&net&&net.V1&&(type==='lay'||type==='buy'))?rlWP(net,s):0;
  const ot=gene.oneTrick||null;
  const wpa=(net&&net.wpaPriors)||(typeof RL_WEIGHTS!=='undefined'&&RL_WEIGHTS&&RL_WEIGHTS.meta&&RL_WEIGHTS.meta.wpaPriors)||null;
  const wpaCards=(wpa&&wpa.cards)||null,wpaPairs=(wpa&&wpa.pairs)||null;
  for(let i=0;i<opts.length;i++){
    const op=opts[i],a=op.a,id=op.id,cd=id?CARDS[id]:null;let dz=0;
    if(ot&&cd&&(type==='buy'||type==='lay')){
      if(ot.card&&id===ot.card)dz+=(ot.weight||2.0)*(type==='buy'?1.2:0.6);
      if(ot.fac&&(cd.factions||[]).includes(ot.fac))dz+=(ot.weight||1.4)*0.55;
    }
    if(a[31]===1){
      if(type==='lay'&&gene.layBias)dz+=gene.layBias;
      if(type==='buy'&&gene.buyBias)dz+=gene.buyBias;
      if(ctx&&ctx.urgent&&gene.vpUrgency)dz-=gene.vpUrgency*0.6;
      if(ctx&&type==='lay'&&(gene.shopPlan||gene.shopMoney)&&ctx.extraDrawMoney>=1.2)dz+=(gene.shopMoney||gene.shopPlan)*0.45;
      if(ctx&&type==='lay'&&gene.holdHandMoney){
        const need=ctx.shopUnlockGain>=0.7?Math.min(2.2,ctx.shopUnlockGain):(!ctx.urgent&&p.money<=2&&p.hand.length>=2&&(ctx.ownedTags.extraBuy||ctx.ownedTags.costHigh)?0.9:0);
        if(need>0)dz+=gene.holdHandMoney*(0.45+0.45*need-(ctx.urgent?0.5:0));
      }
      if(gene.holdFlipAtk&&type==='lay'&&p.hand.some(c=>typeof def(c).atk==='number'&&def(c).atk>=2)&&ctx.myCtl===0)dz+=0.5*gene.holdFlipAtk;
      if(ctx&&gene.sfSearch&&wp0)dz+=gene.sfSearch*3.5*(_rlProjectWP(net,s,p,type,op,ctx)-wp0);
    }else if(ctx){
      const dIdx=op.d!=null&&op.d>=0?op.d:-1,D=dIdx>=0?G.districts[dIdx]:null,P=D&&D.policy||{};
      const flips=a[23]===1&&a[27]===0&&a[30]>0;
      if(a[23]===1){
        if(flips&&gene.flip)dz+=gene.flip*(ctx.myCtl+1>=ctx.oppMaxCtl+2?1.6:1.0);
        if(a[28]===1&&((type==='lay'&&a[30]>-0.2)||(type==='target'&&a[35]===1))&&gene.threat)dz+=gene.threat;
        if(a[27]===1&&a[26]<0.3&&type==='lay'&&gene.threat)dz+=0.5*gene.threat*(ctx.oppBuyAtk>=6?1.3:1.0);
        if(ctx.urgent&&a[28]===1&&a[30]>0&&gene.vpUrgency)dz+=gene.vpUrgency;
      }
      if(gene.localVP&&type==='lay'&&cd){const vts=(cd.rule&&cd.rule.votes)||0;
        if(vts>0&&(a[27]===1||flips))dz+=gene.localVP*(0.45+0.35*ctx.presClose);
        if(flips)dz+=gene.localVP*0.35}
      if(P.popControl&&cd&&type==='lay')dz+=((cd.pop||0)*0.25)-(a[1]===1?0.3:0);
      if(P.holdShop===2&&flips&&(gene.shopPlan||gene.shopMoney))dz+=(gene.shopPlan||gene.shopMoney)*0.5;
      if(gene.corpPlay&&D&&type==='lay'){
        const hasMyCorp=(D.corps||[]).some(k=>k.owner===p.idx);
        if(hasMyCorp)dz+=gene.corpPlay*0.35;
        if(cd&&(P.playAtk==='all'||(P.playAtk==='Progressive'&&(cd.factions||[]).includes('Progressive'))||P.corpCash&&(cd.factions||[]).includes('Corporate')||P.foreignEntrench&&(cd.factions||[]).includes('Foreigner')))dz+=gene.corpPlay*0.45;
      }
      if(a[32]===1&&gene.clsHold)dz+=gene.clsHold;
      if(cd&&(type==='lay'||type==='buy')){
        const fs=cd.factions||[];
        if(gene.combo){let shared=0;for(let j=0;j<fs.length;j++)if((ctx.facOwned[fs[j]]||0)>=2||ctx.topFacs.has(fs[j]))shared=1;if(shared)dz+=gene.combo}
        if(type==='buy'&&(gene.shopPlan||gene.shopMoney)){
          const vts=(cd.rule&&cd.rule.votes)||0,atk=typeof cd.atk==='number'?cd.atk:0,isFor=fs.includes('Foreigner');
          const nextBoost=(!isFor||p.deck.length<5?1.0:0.4)*(vts*0.4+(atk>=2?0.22:0));
          dz+=(gene.shopPlan||0)*nextBoost+(gene.shopMoney||0)*nextBoost*0.5;
          if(gene.deckSync){if(!isFor&&(vts>0||atk>=2))dz+=gene.deckSync*0.3;if(ctx.oppBuyVotes>=4&&atk>0)dz+=gene.deckSync*0.25}
        }
        if(gene.corpW&&D&&!P.noCorps&&(D.corps||[]).length<3&&_rlHasCorpAb(cd)){const y=typeof PFAC!=='undefined'&&P.f&&PFAC[P.f]?PFAC[P.f].yield:null;
          if(y==='half'||y==='atk'||y==='money')dz+=gene.corpW*0.55}
        if(gene.wpaW&&wpaCards&&wpaCards[id]!=null)dz+=gene.wpaW*wpaCards[id];
        if(gene.wpaW&&wpaPairs&&type==='buy'){let pw=0,pn=0;for(const [k,v] of Object.entries(wpaPairs)){if(!k.includes(id))continue;const [a0,b0]=k.split('|');const oth=a0===id?b0:b0===id?a0:null;if(oth&&ctx.ownedSet&&ctx.ownedSet.has(oth)){pw+=v;pn++}}if(pn)dz+=gene.wpaW*(pw/pn)}
      }
      if(gene.sfSearch&&wp0)dz+=gene.sfSearch*3.5*(_rlProjectWP(net,s,p,type,op,ctx)-wp0);
      if(gene.clsDarkMoney&&type==='lay'&&id==='dark-money'){if(a[32]===1)dz+=2.8*gene.clsDarkMoney;else if(!p.upHit||p.pop>=-1)dz-=1.8*gene.clsDarkMoney}
      if(gene.silenceDisc&&type==='lay'&&id==='silence'&&p.idx!==G.president){if(a[32]===1)dz+=2.8*gene.silenceDisc;else dz-=2.5*gene.silenceDisc}
      if(type==='target'&&op.c&&/silence/i.test(G.target&&G.target.title||'')){if(op.c.owner===p.idx)dz-=8.0}
      if(gene.internTech){
        if(type==='target'&&id==='intern'&&a[35]===1)dz+=2.2*gene.internTech;
        if(type==='buy'&&cd&&(allInPlay().some(k=>k.owner===p.idx&&!k.activated&&!k.silenced&&k.id==='rally')||p.hand.some(k=>k.id==='rally'))){
          const vts=(cd.rule&&cd.rule.votes)||0,atk=typeof cd.atk==='number'?cd.atk:0;
          if(!(cd.factions||[]).includes('Foreigner')&&(vts>0||atk>=2))dz+=1.2*gene.internTech;
        }
      }
        if(gene.secEcon&&p.idx!==G.president&&(type==='lay'||type==='buy')&&cd){
        const vts=(cd.rule&&cd.rule.votes)||0,popv=cd.pop||0;
        if(ctx.myCtl>=1){if(vts>0||popv>0)dz+=0.9*gene.secEcon;if(_rlHasCorpAb(cd))dz+=0.8*gene.secEcon}
      }
      if(gene.holdHandMoney&&type==='lay'&&cd&&a[32]!==1&&!flips&&ctx.shopUnlockGain>=0.7&&ctx.needHoldCash>=1&&p.hand.length<=ctx.needHoldCash+1){
        const vts=(cd.rule&&cd.rule.votes)||0,atk=typeof cd.atk==='number'?cd.atk:0;
        if(vts===0&&atk<=1&&(id==='ai'||id==='hoa'||(cd.pop||0)<=0))dz-=0.85*gene.holdHandMoney;
      }
      if(gene.shadowRally&&type==='activate'&&(id==='rally'||id==='state-assigned-body')){
        if(allInPlay().some(k=>k.owner===p.idx&&k.faceUp&&!k.activated&&!k.silenced&&k.id==='shadow'))dz-=4.0*gene.shadowRally;
      }
      if(gene.buyDeny&&type==='buy'&&cd){
        const tg=_rlCardTags(cd),vts=(cd.rule&&cd.rule.votes)||0,atk=typeof cd.atk==='number'?cd.atk:0;
        const oppThreat=(ctx.oppBuyVotes>=3||ctx.oppBuyAtk>=4||ctx.urgent)?1.0:0.45;
        if(tg&&tg.disrupt)dz+=1.15*gene.buyDeny*oppThreat;
        if(vts>=2||atk>=3||(tg&&tg.draw))dz+=0.75*gene.buyDeny*oppThreat;
        if(tg&&tg.corp&&(ctx.oppBuyVotes>=3||ctx.oppBuyAtk>=4))dz+=0.55*gene.buyDeny;
      }
      if(gene.comboSyn&&cd){
        const tg=_rlCardTags(cd),ot=ctx.ownedTags;
        if(tg){
          const mult=type==='buy'?1.0:(type==='lay'?0.65:0.45);
          if(tg.manip&&ot.playTop)dz+=1.2*gene.comboSyn*mult;
          if(tg.playTop&&ot.manip)dz+=1.2*gene.comboSyn*mult;
          if(tg.atkBuff&&ot.ent)dz+=0.95*gene.comboSyn*mult;
          if(tg.ent&&ot.atkBuff)dz+=0.95*gene.comboSyn*mult;
          if(tg.move&&ot.enter)dz+=1.0*gene.comboSyn*mult;
          if(tg.enter&&ot.move)dz+=1.0*gene.comboSyn*mult;
          if(tg.draw&&(ot.playHand||ot.discardTrig||ot.skipDiscard))dz+=0.95*gene.comboSyn*mult;
          if((tg.playHand||tg.discardTrig||tg.skipDiscard)&&ot.draw)dz+=0.9*gene.comboSyn*mult;
          if(tg.skipDiscard&&(ot.discardTrig||ot.playHand))dz+=0.85*gene.comboSyn*mult;
          if(tg.discardTrig&&(ot.skipDiscard||ot.manip))dz+=0.85*gene.comboSyn*mult;
        }
      }
      if(gene.policyCorp&&cd){
        const tg=_rlCardTags(cd);
        if(tg&&tg.corp){
          if(D&&type==='lay'){const y=typeof PFAC!=='undefined'&&P.f&&PFAC[P.f]?PFAC[P.f].yield:null;
            const yv=P.noCorps?-2.5:(D.corps||[]).length>=3?-0.6:(y==='half'?1.6:y==='atk'?1.3:y==='money'?1.1:y==='pop'?0.8:0.2);
            dz+=gene.policyCorp*yv}
          else if(type==='buy'){let bestY=0;for(let di=0;di<G.districts.length;di++){const P0=G.districts[di].policy||{};if(P0.noCorps||(G.districts[di].corps||[]).length>=3)continue;const y0=typeof PFAC!=='undefined'&&P0.f&&PFAC[P0.f]?PFAC[P0.f].yield:null;const v0=y0==='half'?1.5:y0==='atk'?1.2:y0==='money'?1.0:y0==='pop'?0.75:0.2;if(v0>bestY)bestY=v0}
            dz+=gene.policyCorp*(bestY?bestY:-0.8)}
        }
      }
      if(gene.shopCombo&&cd){
        const tg=_rlCardTags(cd),ot=ctx.ownedTags;
        if(tg){const mult=type==='buy'?1.0:0.45;
          // Corporations + +Atk to Entrenched cards
          if((tg.corp&&(ot.atkBuff||ot.ent))||(tg.atkBuff&&ot.corp&&ot.ent)||(tg.ent&&ot.corp&&ot.atkBuff))dz+=1.15*gene.shopCombo*mult;
          // Corporations + expensive cards / money sinks
          if((tg.corp&&(ot.costHigh||ot.moneySink))||((tg.costHigh||tg.moneySink)&&ot.corp))dz+=1.05*gene.shopCombo*mult;
          // Kill/purge own cards + discard-cares
          if((tg.selfKillPurge&&ot.discardTrig)||(tg.discardTrig&&ot.selfKillPurge))dz+=1.1*gene.shopCombo*mult;
          // Manipulate + discard from hand + discard-cares
          if((tg.handDiscard&&(ot.manip||ot.discardTrig))||((tg.manip||tg.discardTrig)&&ot.handDiscard))dz+=1.05*gene.shopCombo*mult;
          // 3-in-zone / control-cares + movement / zone movers
          if(((tg.count3||tg.ctlCare)&&ot.mover)||(tg.mover&&(ot.count3||ot.ctlCare)))dz+=1.1*gene.shopCombo*mult;
        }
      }
      if(gene.atkOverthrow&&cd){
        const atk=typeof cd.atk==='number'?cd.atk:0,tg=_rlCardTags(cd);
        if(ctx.myBoardAtk>=ctx.oppMaxBoardAtk){
          if(type==='buy'&&(atk>=2||(tg&&tg.atkBuff)))dz+=gene.atkOverthrow*(atk*0.4+(tg&&tg.atkBuff?0.7:0));
          if(type==='lay'&&flips&&(atk>0||(tg&&tg.atkBuff)))dz+=gene.atkOverthrow*1.1;
        }
      }
      if(gene.gtoAtkPlace&&type==='lay'&&cd&&dIdx>=0){
        const addAtk=typeof cd.atk==='number'?cd.atk:0;
        if(addAtk>0&&typeof power==='function'&&typeof oppPow==='function'){
          const dMine=power(dIdx,p.idx),dOpp=oppPow(dIdx,p.idx),lead=dMine-dOpp;
          if(ctx.oppMaxCtl>=1&&lead>=0&&lead<=2)dz+=0.9*gene.gtoAtkPlace;
          else if(ctx.myCtl>=1&&lead<0&&dMine+addAtk>dOpp)dz+=1.3*gene.gtoAtkPlace;
          else if(lead>=4)dz-=0.75*gene.gtoAtkPlace;
        }
      }
      if(gene.holdFlipAtk&&type==='lay'&&cd&&a[32]===1){
        const atk=typeof cd.atk==='number'?cd.atk:0;
        if(atk>=2)dz+=gene.holdFlipAtk*(ctx.myCtl>=1?1.7:1.2);
      }
      if(gene.typePolCombo&&cd){
        const tg=_rlCardTags(cd),fs=cd.factions||[];
        if(ctx.polLimit&&tg&&(tg.move||tg.mover))dz+=1.1*gene.typePolCombo;
        if(fs.some(f=>ctx.polFacs.has(f)))dz+=0.85*gene.typePolCombo;
        if(tg&&tg.careFac){const have=ctx.facOwned[tg.careFac]||0;dz+=gene.typePolCombo*(0.35*Math.min(4,have)+(ctx.polFacs.has(tg.careFac)?0.7:0))}
      }
      if(gene.popLockOpp&&ctx.oppLowPopVotes&&cd){
        const tg=_rlCardTags(cd);
        if(tg&&(tg.giveOppAI||tg.oppPopHurt))dz+=1.45*gene.popLockOpp;
      }
      if(gene.spreadVotes&&ctx.oppBuyDisrupt>0&&type==='lay'&&cd&&dIdx>=0&&((cd.rule&&cd.rule.votes)||0)>0){
        const mv=G.districts[dIdx].cards.filter(c=>c.owner===p.idx&&c.faceUp&&votesOn(c)>0).length;
        dz+=mv===0?1.1*gene.spreadVotes:-0.7*mv*gene.spreadVotes;
      }
      if(gene.econDiscard&&cd){
        const tg=_rlCardTags(cd),ot=ctx.ownedTags;
        if(tg){const mult=type==='buy'?1.0:0.45;
          if((tg.moneyGain||tg.corp)&&ot.extraBuy)dz+=1.0*gene.econDiscard*mult;
          if(tg.extraBuy&&(ot.moneyGain||ot.corp||p.money>=3))dz+=1.0*gene.econDiscard*mult;
          if(tg.costHigh&&(ot.moneyGain||ot.extraBuy))dz+=0.8*gene.econDiscard*mult;
          if(tg.discardScale&&ot.pileDiscard)dz+=1.15*gene.econDiscard*mult;
          if(tg.pileDiscard&&ot.discardScale)dz+=1.15*gene.econDiscard*mult;
        }
      }
      if(gene.deckTempo&&cd){
        const tg=_rlCardTags(cd),vts=(cd.rule&&cd.rule.votes)||0,isFor=(cd.factions||[]).includes('Foreigner');
        if(type==='buy'){
          if(ctx.deckSize>=12&&(cd.cost||0)<=1&&vts===0&&(!tg||(!tg.draw&&!tg.selfKillPurge)))dz-=0.85*gene.deckTempo;
          if(!isFor&&ctx.remDeck<=5&&(vts>0||(typeof cd.atk==='number'&&cd.atk>=2)||(tg&&tg.draw)))dz+=0.8*gene.deckTempo;
          if(tg&&(tg.draw||tg.selfKillPurge||tg.manip))dz+=0.75*gene.deckTempo;
        }
      }
      if(gene.purgeOpt&&cd){
        const tg=_rlCardTags(cd),vts=(cd.rule&&cd.rule.votes)||0,maxVP=Math.max(p.vp,ctx.maxOpp||0);
        if(type==='target'&&op.c&&op.c.owner===p.idx&&a[35]===1){
          if((id==='hoa'||id==='ai'||id==='intern')&&ctx.deckSize>=10)dz+=2.0*gene.purgeOpt;
          if(id==='voter'&&ctx.deckSize>=13)dz+=1.2*gene.purgeOpt;
          if(vts>=2||(tg&&(tg.ent||tg.draw))||(cd.cost||0)>=3||ctx.deckSize<=9)dz-=2.2*gene.purgeOpt;
        }
        if(type==='buy'){
          const greenPhase=maxVP>=ctx.VW*0.55;
          if(!greenPhase&&tg&&(tg.selfKillPurge||tg.draw||tg.moneyGain||tg.corp))dz+=0.8*gene.purgeOpt;
          if(greenPhase&&(vts>0||(typeof cd.atk==='number'&&cd.atk>=3)))dz+=0.95*gene.purgeOpt;
        }
      }
      if(gene.drawEngine&&cd){
        const tg=_rlCardTags(cd),ot=ctx.ownedTags;
        if(tg&&tg.draw&&(type==='buy'||type==='lay'||type==='activate')){
          const eng=(ot.atkBuff+ot.corp+ot.playTop+ot.moneySink>=2||ctx.deckSize<=12)?1.0:0.55;
          dz+=1.05*gene.drawEngine*eng;
        }
      }
      if(gene.presCare&&cd){
        const tg=_rlCardTags(cd),vts=(cd.rule&&cd.rule.votes)||0;
        if(tg&&tg.needPres){
          const mult=type==='buy'?1.5:(type==='lay'?0.95:0.75);
          if(ctx.iAmPres)dz+=mult*gene.presCare;
          else dz-=0.85*gene.presCare*(type==='buy'?1.0:0.5);
        }
        if(tg&&tg.needNotPres){
          const mult=type==='buy'?1.35:(type==='lay'?0.9:0.7);
          if(!ctx.iAmPres){
            let bonus=mult;
            if(id==='freedom-fighter'&&(ctx.presHasCorps>0||ctx.presHasEnt>0))bonus+=0.95;
            else if(ctx.presBoardVotes>=ctx.myBoardVotes)bonus+=0.35;
            dz+=bonus*gene.presCare;
          }else{
            dz-=(id==='freedom-fighter'?1.35:0.95)*gene.presCare*(type==='buy'?1.0:0.6);
          }
        }
        if(type==='buy'){
          if(ctx.iAmPres&&ctx.ownedTags.needPres>=1&&(vts>=2||(cd.pop||0)>=2))dz+=0.55*gene.presCare;
          if(!ctx.iAmPres&&ctx.ownedTags.needNotPres>=2&&(_rlHasCorpAb(cd)||vts>=1))dz+=0.35*gene.presCare;
        }
      }
      if(gene.exploitVote&&ctx.oppVoteN>=1&&cd){
        const vts=(cd.rule&&cd.rule.votes)||0,tg=_rlCardTags(cd);
        if(ctx.oppPresRatio>=0.75){
          if(type==='buy'&&tg&&(tg.corp||tg.ent))dz+=0.6*gene.exploitVote;
          if(type==='lay'&&a[23]===1&&a[27]===1&&vts>0)dz+=0.55*gene.exploitVote;
        }else if(ctx.oppPresRatio<=0.35&&vts>0&&(type==='buy'||type==='lay')){
          dz+=0.65*gene.exploitVote;
        }
      }
      if(gene.exploitPlace&&ctx.oppLayTot>=3&&cd){
        if(type==='lay'&&dIdx>=0&&typeof power==='function'&&typeof oppPow==='function'){
          const sh=ctx.oppLayShare[dIdx]??0.33,dMine=power(dIdx,p.idx),dOpp=oppPow(dIdx,p.idx),lead=dMine-dOpp;
          if(sh<0.24&&(flips||a[27]===1))dz+=0.85*gene.exploitPlace;
          else if(sh>=0.44){
            if(flips||(a[27]===1&&lead>=0&&lead<=2))dz+=0.75*gene.exploitPlace;
            else if(lead<=-3)dz-=0.9*gene.exploitPlace;
          }
          if(ctx.oppAtkRate<0.42){
            if(flips)dz+=0.8*gene.exploitPlace;
            if(a[27]===1&&lead>=2&&a[1]===1)dz-=0.65*gene.exploitPlace;
          }else if(ctx.oppAtkRate>=0.68){
            if(a[27]===1&&lead>=0&&lead<=2&&a[1]===1)dz+=0.75*gene.exploitPlace;
          }
        }
        if(type==='buy'&&ctx.oppAtkRate>=0.68&&typeof cd.atk==='number'&&cd.atk>=2)dz+=0.55*gene.exploitPlace;
      }
      if(gene.exploitCls&&ctx.oppClsHolding+ctx.oppClsLaid>=1&&cd){
        const hasRisk=ctx.oppClsHolding>0&&(ctx.oppClsAtkRate>=0.25||(ctx.oppClsLaid>=2&&ctx.oppClsRev>0));
        if(type==='lay'&&dIdx>=0&&typeof power==='function'&&typeof oppPow==='function'){
          const dMine=power(dIdx,p.idx),dOpp=oppPow(dIdx,p.idx),lead=dMine-dOpp;
          if(hasRisk&&a[27]===1&&lead>=0&&lead<=2&&a[1]===1)dz+=0.95*gene.exploitCls;
          if(ctx.oppClsHolding>0&&ctx.oppClsDisruptRate>=0.25&&((cd.rule&&cd.rule.votes)||0)>0){
            const mv=G.districts[dIdx].cards.filter(c=>c.owner===p.idx&&c.faceUp&&votesOn(c)>0).length;
            dz+=(mv===0?0.65:-0.65*mv)*gene.exploitCls;
          }
          if(ctx.oppClsHolding>0&&ctx.oppClsLaid>=2&&ctx.oppClsRev===0&&flips)dz+=0.7*gene.exploitCls;
          if(a[32]===1&&(id==='silence'||typeof disrupts==='function'&&disrupts(op.c||cd))&&ctx.oppLayTot>=3)dz+=0.85*gene.exploitCls;
        }
        if(type==='activate'&&ctx.oppClsHolding>0&&ctx.oppClsDisruptRate>=0.25&&op.c){
          const hi=(votesOn(op.c)>=2||(typeof atkOf==='function'&&atkOf(op.c)>=3))?1:0;
          dz+=(a[33]===1?(hi?-0.6:0.35):0)*gene.exploitCls;
        }
      }
    }
    if(dz)z[i]+=dz;
  }
}
/* ---------- AI personalities ----------
   Logit-bias profiles applied on top of a net (after any gene, so the two compose). They use only what the deciding player can see:
   the option itself, own cards, public board / VP / money, and face-up opposing cards.
   Weights (all in logits): atk per Attack point, votes per vote, pop per popularity point, cost per $ of price, money/draw/disrupt
   by card tag, flip = lay that takes a District (x1.5 if that would overthrow), contest = add Attack where behind, weak = extra for the
   smallest gap that can be flipped, harm/expose = harmful targets on opponents (expose: in a close District), pass = lay nothing,
   buyNone = buy nothing, hold = keep cards as money when that unlocks a purchase, beat = winning presidential bid (cheapest one),
   keep = votes into a District already held, syn/base = measured pair synergy with owned cards / card base value (rlSetSynergy). */
const RL_PERSONAS={
  aggressive:{atk:0.3,buyAtk:0.5,flip:1.0,contest:0.5,disrupt:0.5,harm:0.9,pass:-0.15,k:4},
  economic:{cost:0.45,money:0.9,draw:0.5,buyNone:-1.2,hold:0.7,k:3},
  political:{votes:0.8,pop:0.22,flip:0.5,keep:0.5,beat:1.0,k:6},
  opportunistic:{flip:0.7,weak:0.9,harm:0.5,expose:0.9,adapt:0.5,k:4},
  combo:{syn:1.6,base:0.35,k:10},
};
let _rlSyn=null; // {cards:{id:value}, pairs:{"a|b":interaction}} (ids sorted) built by rl/eval/synergy.py --export; optional (without it "combo" adds nothing)
function rlSetSynergy(t){_rlSyn=t&&t.pairs&&t.cards?t:null;return !!_rlSyn}
function rlSynergySum(id,owned){
  if(!_rlSyn)return 0;
  let v=0;for(const o of owned){const x=_rlSyn.pairs[id<o?id+'|'+o:o+'|'+id];if(x)v+=x}
  return v;
}
function _rlPersonaAdjust(p,type,opts,z,name){
  const main=RL_PERSONAS[name];if(!main)return;
  let maxOppVp=0;for(const q of G.players)if(q!==p&&q.vp>maxOppVp)maxOppVp=q.vp;
  const parts=[[main,1]];
  if(main.adapt&&p.vp!==maxOppVp)parts.push([p.vp<maxOppVp?RL_PERSONAS.aggressive:RL_PERSONAS.political,main.adapt]);
  const ctl=G.players.map(()=>0);for(let d=0;d<G.districts.length;d++){const c=controller(d);if(c!=null)ctl[c]++}
  const overthrowNext=ctl[p.idx]+1>=Math.max(0,...ctl.filter((_,i)=>i!==p.idx))+2;
  const owned=parts.some(([w])=>w.syn)?new Set(rlOwned(p).map(c=>c.id)):null;
  let unlock=false;if(type==='lay'){const max=p.money+p.hand.length;unlock=G.shop.some(id=>{const c=CARDS[id];return c&&c.cost>p.money&&c.cost<=max})}
  for(let i=0;i<opts.length;i++){
    const op=opts[i],a=op.a;let dz=0;
    // never read the stats of a face-down card that is not ours
    const visible=!op.c||op.c.owner===p.idx||op.c.faceUp,cd=op.id&&visible?CARDS[op.id]:null;
    const atk=cd&&typeof cd.atk==='number'?cd.atk:0,votes=cd?(cd.rule&&cd.rule.votes)||cd.votes||0:0,pop=cd?cd.pop||0:0,cost=cd?cd.cost||0:0;
    const tg=cd?_rlCardTags(cd):null;
    const D=a[23]===1,my=a[24]*10,opp=a[25]*10,mine=a[27]===1,theirs=a[28]===1,flips=D&&!mine&&a[30]>0,none=a[31]===1;
    for(const [w,k] of parts){
      let x=0;
      if(type==='lay'||type==='buy'){
        if(none){if(type==='lay')x+=(w.pass||0)+(unlock?w.hold||0:0);else x+=w.buyNone||0}
        else if(cd){
          const half=a[32]===1?0.5:1; // Classified: the card's printed effect is delayed
          x+=half*((w.atk||0)*atk+(w.votes||0)*votes+(w.pop||0)*pop);
          if(type==='buy')x+=(w.cost||0)*cost+(w.buyAtk||0)*(atk-1.5);
          if(tg){if(tg.moneyGain||tg.corp||tg.extraBuy)x+=w.money||0;if(tg.draw)x+=w.draw||0;if(tg.disrupt)x+=w.disrupt||0}
          if(w.syn&&_rlSyn){const s=Math.max(-2,Math.min(2,rlSynergySum(op.id,owned)));x+=(type==='buy'?1:0.5)*(w.syn*s+(w.base||0)*(_rlSyn.cards[op.id]||0))}
          if(type==='lay'&&D){
            if(flips){x+=(w.flip||0)*(overthrowNext?1.5:1);if(w.weak)x+=w.weak*Math.max(0,1-Math.max(0,opp-my)/5)}
            if(!mine&&opp>0&&atk>0)x+=w.contest||0;
            if(mine&&votes>0)x+=w.keep||0;
          }
        }
      }else if(type==='target'&&op.c&&a[35]===1){
        if(op.c.owner!==p.idx){x+=w.harm||0;if(D&&Math.abs(my-opp)<=3)x+=w.expose||0;x+=0.3*(w.atk||0)*atk}
        else x-=0.5*(w.harm||0);
      }else if(type==='district'&&D){
        if(a[35]===1)x+=(w.harm||0)*Math.max(-1,Math.min(1,(opp-my)/5));
        else if(flips)x+=w.flip||0;else if(!mine&&opp>0)x+=w.contest||0;
      }else if(type==='activate'&&a[33]===1&&tg){
        if(tg.disrupt)x+=w.disrupt||0;if(tg.moneyGain||tg.corp)x+=w.money||0;
      }else if(type==='vote'&&w.beat){
        x+=a[45]>0?w.beat*(a[45]-0.8*a[44]):-0.5*w.beat*a[44];
      }
      dz+=k*(w.k||1)*x;
    }
    if(dz)z[i]+=dz;
  }
}
// A net seat with a personality, for the UI / harnesses: rlPersonaAI('aggressive') or makeAI('rl-aggressive').
function rlPersonaAI(name){const a=makeAI('rl');if(RL_PERSONAS[name])a.persona=name;return a}

let _rlConfLog=null;
function _rlAnalyzeConf(log,winner){
  const thrs=[['95',0.95],['97',0.97],['98',0.98]],stks=[1,3],crossings={};
  for(const [tk,tv] of thrs){
    for(const sk of stks){
      let streak=0,sLead=-1,first=null;
      for(let i=0;i<log.length;i++){
        const ev=log[i],p0=ev.pid===0?ev.wp:(1-ev.wp);
        const leader=p0>=0.5?0:1,conf=p0>=0.5?p0:(1-p0);
        if(conf>=tv){streak=(leader===sLead)?streak+1:1;sLead=leader}else{streak=0;sLead=-1}
        if(!first&&streak>=sk){first={turn:ev.turn,decision_idx:i+1,leader_player_id:leader,predicted_p:conf};break}
      }
      const key=`${tk}_${sk}`;
      if(first){
        const totT=G?G.round:0,totD=log.length;
        crossings[key]={turn:first.turn,decision_idx:first.decision_idx,leader_player_id:first.leader_player_id,predicted_p:first.predicted_p,
          dead_turns:Math.max(0,totT-first.turn),dead_decisions:Math.max(0,totD-first.decision_idx),
          false_positive:(winner==null||first.leader_player_id!==winner)};
      }else crossings[key]=null;
    }
  }
  return {total_turns:G?G.round:0,total_decisions:log.length,winner,crossings};
}
// Pick one option. While training (ai.rec) every choice is recorded for PPO.
function rlPick(p,type,opts){
  if(opts.length===1)return 0;
  let idx=null;
  if(opts.length>RL_MAXOPT){idx=opts.map((_,i)=>i);const last=idx.pop();idx=shuffle(idx).slice(0,RL_MAXOPT-1);idx.push(last);opts=idx.map(i=>opts[i])}
  const ai=p.ai,net=ai.net||RL.net;
  const s=rlState(p);
  const bd=net&&net.board?{n:s.board.n,I:s.board.I.map(id=>id?(net.ix.get(id)||0):0),F:s.board.F.subarray(0,s.board.n*RL_BTF)}:null; // cf2 training record
  const wpVal=(ai.rec||_rlConfLog)?(net&&net.V1?rlWP(net,s):0.5):0.5;
  if(_rlConfLog)_rlConfLog.push({pid:p.idx,turn:G?G.round:0,wp:wpVal});
  const doSearch=typeof ismctsShouldRun==='function'&&ismctsShouldRun(p,type)&&typeof ismctsPick==='function';
  const _runSearchWithTemp=()=>{
    if(typeof RL_SEARCH==='undefined')return null;
    const prevST=RL_SEARCH.sampleTemp||0,prevGN=!!RL_SEARCH.useGumbelNoise;
    RL_SEARCH.useGumbelNoise=!!ai.logSearch;
    if(ai.logSearch&&RL_SEARCH.tempEarly>0){
      const rnd=G?(G.round||1):1;
      RL_SEARCH.sampleTemp=rnd<=(RL_SEARCH.tempSwitchRound||4)?RL_SEARCH.tempEarly:(RL_SEARCH.tempLate??0.25);
    }else RL_SEARCH.sampleTemp=0;
    try{return ismctsPick(type,p,opts,net,ai.gene)}finally{RL_SEARCH.sampleTemp=prevST;RL_SEARCH.useGumbelNoise=prevGN}
  };
  if(doSearch&&!ai.rec){
    const sk=_runSearchWithTemp();
    if(sk!=null&&sk>=0&&sk<opts.length){
      if(ai.logSearch&&typeof RL_SEARCH!=='undefined'&&(RL_SEARCH.lastPi||RL_SEARCH.lastVisits)){
        if(!ai.sLog)ai.sLog=[];
        const tgt=(RL_SEARCH.lastPi||RL_SEARCH.lastVisits).slice();
        ai.sLog.push({s:s.slice(),o:opts.map(o=>o.a.slice()),ci:opts.map(o=>o.id?(net.ix.get(o.id)||0):0),vc:tgt,pid:p.idx,ph:RL_TYPES.indexOf(type),turn:G?G.round:0,
          sims:RL_SEARCH.lastSims||0,rq:RL_SEARCH.lastQ!=null?RL_SEARCH.lastQ:0.5,qs:RL_SEARCH.lastQStd||0,qg:RL_SEARCH.lastQGap!=null?RL_SEARCH.lastQGap:-1,...(bd?{bi:bd.I,bf:Array.from(bd.F)}:{})});
      }
      return idx?idx[sk]:sk;
    }
  }
  const z=rlLogits(net,s,opts);
  if(ai.gene)_rlGeneAdjust(p,type,opts,z,ai.gene,s,net);
  if(ai.persona)_rlPersonaAdjust(p,type,opts,z,ai.persona);
  const T=(ai.temp??0.3)*(ai.gene&&ai.gene.tempScale?ai.gene.tempScale:1);
  let k=0,m=z[0];for(let i=1;i<z.length;i++)if(z[i]>m){m=z[i];k=i}
  let sq=-2,simsUsed=0,qStd=0;
  if(doSearch&&ai.rec){
    const sk=_runSearchWithTemp();
    if(sk!=null&&sk>=0&&sk<opts.length){
      k=sk;
      sq=typeof RL_SEARCH!=='undefined'&&RL_SEARCH.lastQ!=null?RL_SEARCH.lastQ:0.5;
      simsUsed=typeof RL_SEARCH!=='undefined'?(RL_SEARCH.lastSims||0):0;
      qStd=typeof RL_SEARCH!=='undefined'?(RL_SEARCH.lastQStd||0):0;
    }
  }else if(T>0){
    const e=new Array(z.length);let tot=0;
    for(let i=0;i<z.length;i++){const v=Math.exp((z[i]-m)/T);e[i]=v;tot+=v}
    let r=Math.random()*tot;k=e.length-1;for(let i=0;i<e.length;i++){r-=e[i];if(r<=0){k=i;break}}
  }
  if(ai.rec){
    const effT=T>0?T:1;let sumT=0;for(let i=0;i<z.length;i++)sumT+=Math.exp((z[i]-m)/effT);
    const lpVal=(z[k]-m)/effT-Math.log(sumT);
    const chosenId=opts[k]&&opts[k].id?opts[k].id:null;
    const wp=wpVal;
    ai.buf.push({bd,s,o:opts.map(o=>[o.id?(net.ix.get(o.id)||0):0,o.a]),k,lp:lpVal,t:RL_TYPES.indexOf(type),id:chosenId,wp,sq,sims:simsUsed,rq:sq>=-0.5?sq:wp,qs:qStd});
    if(ai.logSearch&&sq>=-0.5&&typeof RL_SEARCH!=='undefined'&&(RL_SEARCH.lastPi||RL_SEARCH.lastVisits)){
      if(!ai.sLog)ai.sLog=[];
      const tgt=(RL_SEARCH.lastPi||RL_SEARCH.lastVisits).slice();
      ai.sLog.push({s:s.slice(),o:opts.map(o=>o.a.slice()),ci:opts.map(o=>o.id?(net.ix.get(o.id)||0):0),vc:tgt,pid:p.idx,ph:RL_TYPES.indexOf(type),turn:G?G.round:0,
        sims:simsUsed,rq:sq,qs:qStd,qg:RL_SEARCH.lastQGap!=null?RL_SEARCH.lastQGap:-1,...(bd?{bi:bd.I,bf:Array.from(bd.F)}:{})});
    }
  }
  return idx?idx[k]:k;
}
const isRL=p=>!!(p&&p.ai&&p.ai.rl&&(p.ai.net||RL.net));

/* ---------- decisions ---------- */
async function rlLay(p){
  for(let guard=0;guard<20&&p.hand.length;guard++){
    _rlDSnap=_rlBuildDSnap(p);
    let act;
    try{
      const opts=[],acts=[];const clsOk=!G.ui.classifiedPlayed&&p.classified.length<2;
      for(const c of p.hand){const add=isUnit(c)?rlNum(def(c).atk):0;
        for(let d=0;d<G.districts.length;d++){if(!_rlDSnap[d][3])continue;opts.push(rlOpt('lay',p,{id:c.id,c,d,add}));acts.push([c,d])}
        if(clsOk){opts.push(rlOpt('lay',p,{id:c.id,c,cls:1}));acts.push([c,'classified'])}}
      opts.push(rlOpt('lay',p,{none:1}));acts.push(null);
      act=acts[rlPick(p,'lay',opts)];
    }finally{_rlDSnap=null}
    if(!act)break;
    G.ui.sel=act[0].uid;layTo(act[1]);if(p.hand.includes(act[0]))break;
    if(!G.sim)await new Promise(r=>setTimeout(r,180));
  }
}
function rlBuyFrom(p,idxs){
  _rlDSnap=_rlBuildDSnap(p);
  try{const opts=idxs.map(i=>rlOpt('buy',p,{id:G.shop[i],add:(C(G.shop[i]).cost||0)/Math.max(1,p.money)}));
    opts.push(rlOpt('buy',p,{none:1}));const k=rlPick(p,'buy',opts);return k<idxs.length?idxs[k]:null}finally{_rlDSnap=null}
}
function rlBuy(p){
  const idxs=[];G.shop.forEach((id,i)=>{if(C(id).cost<=p.money&&!(p._nbR===G.round&&(p._noBuy||[]).includes(id)))idxs.push(i)});
  return idxs.length?rlBuyFrom(p,idxs):null;
}
// The 620 weights were trained with a harm bit read from the prompt title (not the prompt descriptor): keep that exact rule.
function rlHarmful(t){return /kill|purge|silence|lose|loses|remov|discard|−|-\d|take control|swap|classif/i.test(t)&&!/gain|gets \+|\+\d/i.test(t.replace(/lose[s]? \d+ popularity/,''))}
function rlPickCard(p,title,cards,optional,desc){
  _rlDSnap=_rlBuildDSnap(p);
  try{const harm=rlHarmful(title)?1:0;
    const opts=cards.map(c=>rlOpt('target',p,{id:c.id,c,d:inPlay(c)?districtOf(c):null,harm,optional:optional?1:0}));
    if(optional)opts.push(rlOpt('target',p,{none:1,harm,optional:1}));
    const k=rlPick(p,'target',opts);return k<cards.length?cards[k]:null}finally{_rlDSnap=null}
}
function rlVote(p,f){
  if(f<=0)return 0;
  let myCtl=0;for(let d=0;d<G.districts.length;d++)if(controller(d)===p.idx)myCtl++;
  let maxOppFist=0,maxOppPop=-99;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q!==p){const gf=(G.fist&&G.fist[q.idx])||0;if(gf>maxOppFist){maxOppFist=gf;maxOppPop=q.pop}else if(gf===maxOppFist&&q.pop>maxOppPop)maxOppPop=q.pop}}
  let amts;
  if(f+1<=RL_MAXOPT){amts=Array.from({length:f+1},(_,i)=>i)}
  else{
    const set=new Set([0,f,Math.min(f,maxOppFist),Math.min(f,maxOppFist+1)]);
    for(let k=1;k<=myCtl&&2*k<=f;k++)set.add(Math.max(0,f-2*k));
    const step=Math.max(1,Math.floor(f/(RL_MAXOPT-8)));
    for(let a=0;a<=f&&set.size<RL_MAXOPT;a+=step)set.add(a);
    amts=[...set].sort((a,b)=>a-b);
  }
  const opts=amts.map(amt=>{
    const rem=f-amt,locs=Math.min(myCtl,Math.floor(rem/2)),bank=rem-2*locs;
    const beats=amt>maxOppFist?1:(amt===maxOppFist&&p.pop>maxOppPop?0.8:0);
    return rlOpt('vote',p,{amt,voteF:[amt/Math.max(1,f),beats,locs/3,bank/5,maxOppFist/10]});
  });
  const k=rlPick(p,'vote',opts);
  return opts[k].amt;
}
function rlPickDistrict(p,title,ds,desc){
  _rlDSnap=_rlBuildDSnap(p);
  try{const harm=/kill all|-\d|−/i.test(title)||rlHarmful(title)?1:0;
    return ds[rlPick(p,'district',ds.map(d=>rlOpt('district',p,{d,harm})))]}finally{_rlDSnap=null}
}

/* ---------- hooks (wrap the Hard AI; only "AI: RL" seats are affected) ---------- */
{
  const _aiStep=aiStep;
  aiStep=async function(mode,p){
    if(!isRL(p)||(mode!=='lay'&&mode!=='buy'))return _aiStep(mode,p);
    const prev=G.actor===p.idx?null:G.actor;G.actor=p.idx;
    if(mode==='buy'){let r=null;try{r=rlBuy(p)}finally{G.actor=prev}endStep(r);return}
    try{await rlLay(p)}finally{G.actor=prev}
    if(G.ui.mode===mode&&G.ui.p===p.idx)endStep();
  };
  const _pc=aiPickCard;aiPickCard=function(p,title,cards,optional,desc){if(!isRL(p)||!cards.length)return _pc(p,title,cards,optional,desc);return rlPickCard(p,title,cards,optional,desc)};
  const _pd=aiPickDistrict;aiPickDistrict=function(p,title,ds,desc){if(!isRL(p)||!ds.length)return _pd(p,title,ds,desc);return rlPickDistrict(p,title,ds,desc)};
  const _ch=aiChoose;aiChoose=function(p,title,options,desc){
    if(isRL(p)&&desc&&desc.kind==='buy'){const ok=options.filter(o=>!o.disabled&&o.value!=null&&G.shop[o.value]);if(ok.length)return rlBuyFrom(p,ok.map(o=>o.value))}
    return _ch(p,title,options,desc)};
  if(typeof aiWantsActivate==='function'){const _wa=aiWantsActivate;aiWantsActivate=function(c,p,...r){if(!isRL(p))return _wa(c,p,...r);
    if(c.id==='silence'&&!allInPlay().some(t=>t.owner!==p.idx&&silenceable(t)))return false;
    const d=inPlay(c)?districtOf(c):null;return rlPick(p,'activate',[rlOpt('activate',p,{id:c.id,c,d,yes:1}),rlOpt('activate',p,{id:c.id,c,d,no:1})])===0}}
  const _mk=makeAI;makeAI=function(level,w){if(typeof level==='string'&&level.startsWith('rl-')&&RL_PERSONAS[level.slice(3)])return rlPersonaAI(level.slice(3));if(level==='rl'){const a=_mk('hard');a.level='rl';a.rl=true;a.temp=0.3;a.gene=(typeof RL_WEIGHTS!=='undefined'&&RL_WEIGHTS&&RL_WEIGHTS.meta&&RL_WEIGHTS.meta.bestGene&&RL_WEIGHTS.meta.bestGene.apply)?RL_WEIGHTS.meta.bestGene:null;if(!RL.net)a.rl=false;return a}return _mk(level,w)};
  if(typeof drawNames==='function'){const _dn=drawNames;drawNames=function(){_dn();if(!RL.net)return;
    document.querySelectorAll('select[id^="who"]').forEach((s,idx)=>{const o=document.createElement('option');o.value='rl';o.textContent='AI: Hardest (Champion)';s.insertBefore(o,s.querySelector('option[value="online"]'));if(idx>0)s.value='rl';if(typeof syncSeatAvatarLock==='function')syncSeatAvatarLock(idx)})};
    const npEl=typeof document!=='undefined'&&document.getElementById('np');if(npEl)npEl.onchange=drawNames;
    try{if(document.querySelector('select[id^="who"]'))drawNames()}catch(e){}}
}
if(typeof RL_WEIGHTS!=='undefined')RL.net=rlLoad(RL_WEIGHTS);
if(RL.net&&typeof drawNames==='function')try{drawNames()}catch(e){}

/* ---------- training support (used by rl/rollout.cjs in a headless browser) ---------- */
function rlCardList(){return Object.keys(CARDS).filter(k=>k!=='card-back').sort()}
function rlAgent(net,temp,rec,gene=null){const a=_rlHard();a.level='rl';a.rl=true;a.net=net;a.temp=temp;a.rec=rec;a.gene=gene;a.buf=[];return a}
function _rlHard(){return makeAI('hard')}
// Play `games` games and return the recorded decisions of every RL seat that has rec:true.
// mix: probabilities of opponent kinds {self, hard, medium, snap}; sizes: probabilities of 2/3/4 players.
// extraRate + genes: run `extraRate` (default 10%) of games with candidate extra-variable genes and track per-gene results.
function _rlGameId64(runName,cycle,workerId,gameSeed,gameIdx){
  const tag=`${runName||'gpu1'}:${cycle||0}:${workerId||0}:${gameIdx||0}:${gameSeed>>>0}`;
  const lo=_rlHash32(gameSeed>>>0,tag+':lo');
  const hi=_rlHash32((gameSeed>>>0)^0x9e3779b9,tag+':hi');
  return [lo>>>0,hi>>>0];
}
async function rlRollout({games=32,mix={self:0.5,hard:0.35,medium:0.05,snap:0.1},sizes={2:1},temp=1,pool='auto',extraRate=0,genes=null,snapProbs=null,searchRate=0,searchBudget=35,searchSimBudget=null,searchPhaseSimBudgets=null,searchWallCapMult=null,searchTempEarly=null,searchTempLate=null,searchTempSwitchRound=null,searchAlgo=null,searchDepth=null,searchRolloutRounds=null,searchGumbelK=null,searchCVisit=null,searchCScale=null,searchAdaptive=null,searchDets=4,searchIters=16,searchPhases=null,searchPhaseBudgets=null,logSearch=false,logConfidence=false,runName='gpu1',cycle=0,workerId=0,netIter=0,seeds=null,matchups=null,vpRange=null,freeCard=null,personas=null}={}){
  const net=RL.train,snap=RL.snap||net,poolNets=(RL.snapPool&&RL.snapPool.length)?RL.snapPool:[snap];
  // Rolling / PFSP Opponent Pool
  const pickOldSnap=()=>{
    if(Array.isArray(snapProbs)&&snapProbs.length===poolNets.length&&poolNets.length>1){
      let tot=0;for(let i=0;i<snapProbs.length;i++)tot+=Math.max(0,snapProbs[i]||0);
      if(tot>0){let r=Math.random()*tot;for(let i=0;i<poolNets.length;i++){r-=Math.max(0,snapProbs[i]||0);if(r<=0)return poolNets[i]}return poolNets[poolNets.length-1]}
    }
    return poolNets[Math.floor(Math.random()*poolNets.length)];
  };
  const S=[],O=[],I=[],OF=[0],K=[],LP=[],R=[],T=[],GID=[],SQ=[],GID64=[],CYCLE=[],NETITER=[],SIMS=[],ROOTQ=[],QSTD=[],VPM=[],searchLog=[],confRecords=[];
  const st={games:0,wins:0,decided:0,vsHard:[0,0],rounds:0,hung:0,dec:0,geneStats:{},cardWpa:{},pairWpa:{},cardWin:{},searchGames:0};
  const BN=[],BI=[],BF=[];
  const freeGames=[],freeSamples=[];const fcStat={games:0,deckOk:0,given:{}};
  const pickK=o=>{let r=Math.random();for(const [k,v] of Object.entries(o)){r-=v;if(r<=0)return k}return Object.keys(o)[0]};
  const gList=Array.isArray(genes)&&genes.length?genes:null;
  const pNames=Object.keys(RL_PERSONAS).filter(k=>!(personas&&Array.isArray(personas.names))||personas.names.includes(k)).filter(k=>k!=='combo'||_rlSyn);
  const prevCfg=(typeof RL_SEARCH!=='undefined')?{enabled:RL_SEARCH.enabled,algo:RL_SEARCH.algo,searchDepth:RL_SEARCH.searchDepth,gumbelK:RL_SEARCH.gumbelK,cVisit:RL_SEARCH.cVisit,cScale:RL_SEARCH.cScale,adaptive:RL_SEARCH.adaptive,useGumbelNoise:RL_SEARCH.useGumbelNoise,budget:RL_SEARCH.timeBudgetMs,phaseBudgets:RL_SEARCH.phaseBudgets,simBudget:RL_SEARCH.simBudget,phaseSimBudgets:RL_SEARCH.phaseSimBudgets,wallCapMult:RL_SEARCH.wallCapMult,tempEarly:RL_SEARCH.tempEarly,tempLate:RL_SEARCH.tempLate,tempSwitchRound:RL_SEARCH.tempSwitchRound,dets:RL_SEARCH.numDeterminizations,iters:RL_SEARCH.itersPerDet,depth:RL_SEARCH.maxRolloutDepth,phases:RL_SEARCH.phases}:null;
  try{
  if(searchRate>0&&typeof RL_SEARCH!=='undefined'){RL_SEARCH.resetStats();if(searchAlgo)RL_SEARCH.algo=searchAlgo;if(searchDepth!=null)RL_SEARCH.searchDepth=searchDepth;if(searchGumbelK!=null)RL_SEARCH.gumbelK=searchGumbelK;if(searchCVisit!=null)RL_SEARCH.cVisit=searchCVisit;if(searchCScale!=null)RL_SEARCH.cScale=searchCScale;RL_SEARCH.adaptive=searchAdaptive||null;RL_SEARCH.timeBudgetMs=searchBudget;RL_SEARCH.phaseBudgets=searchPhaseBudgets||null;RL_SEARCH.simBudget=searchSimBudget!=null?searchSimBudget:null;RL_SEARCH.phaseSimBudgets=searchPhaseSimBudgets||null;if(searchWallCapMult!=null)RL_SEARCH.wallCapMult=searchWallCapMult;RL_SEARCH.tempEarly=searchTempEarly!=null?searchTempEarly:0;RL_SEARCH.tempLate=searchTempLate!=null?searchTempLate:0;RL_SEARCH.tempSwitchRound=searchTempSwitchRound!=null?searchTempSwitchRound:4;RL_SEARCH.numDeterminizations=searchDets;RL_SEARCH.itersPerDet=searchIters;RL_SEARCH.maxRolloutDepth=searchRolloutRounds!=null?searchRolloutRounds:2;if(Array.isArray(searchPhases)&&searchPhases.length)RL_SEARCH.phases=searchPhases}
  for(let g=0;g<games;g++){
    const gameSeed=(Array.isArray(seeds)&&seeds[g]!=null)?(seeds[g]>>>0):((Math.floor(_rlOrigRandom()*4294967295)+1)>>>0);
    const gid64=_rlGameId64(runName,cycle,workerId,gameSeed,g);
    const mSpec=(Array.isArray(matchups)&&matchups[g])?matchups[g]:null;
    const n=mSpec?2:+pickK(sizes),kind=mSpec?mSpec.kind:pickK(mix);const me=mSpec?(mSpec.me||0):Math.floor(Math.random()*n);
    const useExtra=!!(gList&&extraRate>0&&Math.random()<extraRate);
    const useSearch=!!(searchRate>0&&(searchRate>=1||Math.random()<searchRate)&&typeof ismctsPick==='function');
    // Personality opponent (training games only): the other seat is the current net with a random persona. It is not recorded and does not search; the learner never has one.
    const persona=(personas&&personas.rate>0&&n===2&&!mSpec&&!logConfidence&&!(Array.isArray(seeds)&&seeds[g]!=null)&&Math.random()<personas.rate)?pNames[Math.floor(Math.random()*pNames.length)]:null;
    if(useSearch)st.searchGames++;
    const activeGene=useExtra?gList[Math.floor(Math.random()*gList.length)]:null;
    const seats=Array.from({length:n},(_,i)=>{
      if(mSpec){
        const role=mSpec.seats[i];
        const sSeat=mSpec.searchSeats?!!mSpec.searchSeats[i]:useSearch;
        const lSeat=mSpec.logSeats?!!mSpec.logSeats[i]:!!(sSeat&&logSearch);
        if(role==='net'){const a=rlAgent(net,temp,true,activeGene);a.search=sSeat;a.logSearch=lSeat;return a}
        if(role==='snap'){const a=rlAgent(snap,temp,true,null);a.search=sSeat;a.logSearch=lSeat;return a}
        return makeAI(role||'hard');
      }
      if(i===me){const a=rlAgent(net,temp,true,activeGene);if(useSearch){a.search=true;if(logSearch)a.logSearch=true}else a.search=false;return a}
      if(persona){const a=rlAgent(net,temp,false,null);a.persona=persona;a.search=false;return a}
      if(kind==='self'){const a=rlAgent(net,temp,true,null);if(logSearch&&searchRate>=1){a.search=true;a.logSearch=true}else a.search=false;return a}
      if(kind==='league'){const a=Math.random()<0.72?rlAgent(net,temp,false):rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      if(kind==='snap'){const a=rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      return makeAI(kind==='medium'?'medium':(kind==='overthrow'?'overthrow':'hard'));
    });
    if(logConfidence&&n===2)_rlConfLog=[];
    // Free-card augmentation (training games only: never seeded/matchup/confidence games): both players get one same-cost shop card shuffled into their starting deck.
    const fcPick=(freeCard&&freeCard.rate>0&&n===2&&!mSpec&&!logConfidence&&!(Array.isArray(seeds)&&seeds[g]!=null)&&Math.random()<freeCard.rate)?(freeCard.mode==='pair'?_rlFreePickPair(freeCard,pool):_rlFreePick(freeCard,pool)):null;
    const fcChk={};let fcVp=0;
    let out;
    try{
      if(Array.isArray(seeds)&&seeds[g]!=null){out=await rlPlaySeeded(seats,gameSeed,{pool,vpRange})}
      else if(fcPick){const vpT=_rlPickVp(vpRange);fcVp=vpT||(typeof VP_DEFAULT!=='undefined'?VP_DEFAULT:12);out=await _rlSimGameFree(seats,pool,vpT,fcPick,fcChk)}
      else{out=await simGame(seats,pool,_rlPickVp(vpRange))}
    }finally{
      if(logConfidence&&n===2&&_rlConfLog){confRecords.push(_rlAnalyzeConf(_rlConfLog,out?out.winner:null));_rlConfLog=null}
      else _rlConfLog=null;
    }
    st.games++;st.rounds+=out.rounds||(G?G.round:0);if(out.hung)st.hung++;
    if(fcPick){
      fcStat.games++;if(fcChk.ok)fcStat.deckOk++;
      for(const id of (fcPick.mode==='pair'?[...fcPick.P,...fcPick.Q]:[fcPick.a,fcPick.b]))fcStat.given[id]=(fcStat.given[id]||0)+1;
      if(fcPick.mode==='pair'){fcStat.pairs=fcStat.pairs||{};fcStat.pairs[fcPick.pairKey]=(fcStat.pairs[fcPick.pairKey]||0)+1}
      freeGames.push({cycle:cycle>>>0,netIter:netIter>>>0,cardA:fcPick.a,cardB:fcPick.b,cost:fcPick.cost,costA:fcPick.costA,costB:fcPick.costB,seatA:fcPick.seatA,...(fcPick.mode==='pair'?{mode:'pair',P:fcPick.P,Q:fcPick.Q,seatP:fcPick.seatA,costP:fcPick.costP,costQ:fcPick.costQ}:{}),winner:out.winner==null?null:out.winner,vpTarget:fcVp,oppType:persona?'persona-'+persona:kind,me:me,search:useSearch?1:0,rounds:out.rounds||(G?G.round:0),hung:out.hung?1:0});
      if(freeCard.debug)freeSamples.push({a:fcPick.a,b:fcPick.b,cost:fcPick.cost,seatA:fcPick.seatA,chk:fcChk});
    }
    const VW=rlVW();
    const pls=out.players||(G?G.players:[]);
    pls.forEach((pl,i)=>{const a=seats[i];if(!a.rec)return;
      const myVp=pl.vp!=null?pl.vp:((out.vps&&out.vps[i])||0);
      const oppVps=pls.filter((_,j)=>j!==i).map((q,j)=>q.vp!=null?q.vp:((out.vps&&out.vps[j])||0));
      const best=oppVps.length?Math.max(...oppVps):0;
      const vpMargin=myVp-best;
      // Single clean terminal value target z in {-1, 0, +1} (no 0.75/0.25 shaping mixture).
      const r=out.winner==null?0:(out.winner===i?1:-1);
      const finalWP=out.winner==null?0.5:(out.winner===i?1:0);
      if(i===me&&activeGene&&activeGene.id){
        const gs=st.geneStats[activeGene.id]||(st.geneStats[activeGene.id]=[0,0,0,0]);
        if(out.winner===i)gs[0]++;if(out.winner!=null)gs[1]++;gs[2]+=r;gs[3]++;
      }else if(i===me&&!activeGene){
        const gs=st.geneStats._base||(st.geneStats._base=[0,0,0,0]);
        if(out.winner===i)gs[0]++;if(out.winner!=null)gs[1]++;gs[2]+=r;gs[3]++;
      }
      if(i===me&&persona){const ps=st.personas||(st.personas={}),r0=ps[persona]||(ps[persona]=[0,0,0]);r0[0]++;if(out.winner===i)r0[1]++;if(out.winner!=null)r0[2]++} // [games, learner wins, decided]
      else if(i===me&&kind!=='self'){st.decided+=out.winner!=null?1:0;if(out.winner===i)st.wins++;if(kind==='hard'&&n===2){st.vsHard[1]++;if(out.winner===i)st.vsHard[0]++}}
      // Compute Coachless-style WPA per card action and companion-pair synergy WPA (especially from One-Trick probes)
      const ownedCards=new Set();
      for(let bi=0;bi<a.buf.length;bi++){const d=a.buf[bi];
        for(let q=0;q<d.s.length;q++)S.push(d.s[q]);
        if(net.board){const b=d.bd;BN.push(b?b.n:0);if(b){for(const x of b.I)BI.push(x);for(let q=0;q<b.F.length;q++)BF.push(b.F[q])}}K.push(d.k);LP.push(d.lp);R.push(r);T.push(d.t);GID.push(g*4+i);SQ.push(d.sq!=null?d.sq:-2);
        GID64.push(gid64[0],gid64[1]);CYCLE.push(cycle>>>0);NETITER.push(netIter>>>0);SIMS.push(d.sims||0);ROOTQ.push(d.rq!=null?d.rq:0.5);QSTD.push(d.qs||0);VPM.push(vpMargin);
        for(const [id,v] of d.o){I.push(id);for(let q=0;q<v.length;q++)O.push(v[q])}OF.push(I.length);
        if(i===me&&d.id&&(typeof STARTER_IDS==='undefined'||!STARTER_IDS.includes(d.id))){
          ownedCards.add(d.id);
          const nextWP=bi+1<a.buf.length?a.buf[bi+1].wp:finalWP;
          const dwp=0.6*(nextWP-d.wp)+0.4*(finalWP-d.wp);
          const cw=st.cardWpa[d.id]||(st.cardWpa[d.id]=[0,0]);cw[0]+=dwp;cw[1]++;
        }
      }
      if(i===me&&ownedCards.size>=2&&a.buf.length){
        const netWpa=finalWP-a.buf[0].wp,arr=[...ownedCards].sort();
        const otCard=activeGene&&activeGene.oneTrick&&activeGene.oneTrick.card;
        if(otCard&&ownedCards.has(otCard)){
          for(const ob of arr){if(ob===otCard)continue;const pk=otCard<ob?otCard+'|'+ob:ob+'|'+otCard;const pw=st.pairWpa[pk]||(st.pairWpa[pk]=[0,0]);pw[0]+=netWpa;pw[1]++}
        }else if(arr.length<=10){
          for(let x=0;x<arr.length;x++)for(let y=x+1;y<arr.length;y++){const pk=arr[x]+'|'+arr[y];const pw=st.pairWpa[pk]||(st.pairWpa[pk]=[0,0]);pw[0]+=netWpa;pw[1]++}
        }
      }
      if(i===me&&out.winner!=null&&pl.deck){
        const pOwned=new Set([...pl.deck,...pl.discard,...pl.hand,...pl.classified,...pl.purged,...(out.inPlay||[]).filter(c=>c.owner===i)].map(c=>c.id));
        const won=out.winner===i?1:0;
        pOwned.forEach(cid=>{if(typeof STARTER_IDS!=='undefined'&&STARTER_IDS.includes(cid))return;if(cid==='ai')return;const cw2=st.cardWin[cid]||(st.cardWin[cid]=[0,0]);cw2[0]+=won;cw2[1]++});
      }
      if(a.sLog&&a.sLog.length){
        const z=out.winner==null?0:(out.winner===i?1:-1);
        for(const sl of a.sLog){
          sl.z=z;if(fcPick)sl.fc=1;sl.gid64=gid64;sl.cyc=cycle>>>0;sl.ni=netIter>>>0;sl.vpm=vpMargin;
          searchLog.push(sl);
        }
        a.sLog=[];
      }
      st.dec+=a.buf.length;a.buf=[]});
  }
  }finally{if(prevCfg&&typeof RL_SEARCH!=='undefined'){RL_SEARCH.enabled=prevCfg.enabled;RL_SEARCH.algo=prevCfg.algo;RL_SEARCH.searchDepth=prevCfg.searchDepth;RL_SEARCH.gumbelK=prevCfg.gumbelK;RL_SEARCH.cVisit=prevCfg.cVisit;RL_SEARCH.cScale=prevCfg.cScale;RL_SEARCH.adaptive=prevCfg.adaptive||null;RL_SEARCH.useGumbelNoise=prevCfg.useGumbelNoise;RL_SEARCH.timeBudgetMs=prevCfg.budget;RL_SEARCH.phaseBudgets=prevCfg.phaseBudgets;RL_SEARCH.simBudget=prevCfg.simBudget;RL_SEARCH.phaseSimBudgets=prevCfg.phaseSimBudgets;RL_SEARCH.wallCapMult=prevCfg.wallCapMult;RL_SEARCH.tempEarly=prevCfg.tempEarly;RL_SEARCH.tempLate=prevCfg.tempLate;RL_SEARCH.tempSwitchRound=prevCfg.tempSwitchRound;RL_SEARCH.numDeterminizations=prevCfg.dets;RL_SEARCH.itersPerDet=prevCfg.iters;RL_SEARCH.maxRolloutDepth=prevCfg.depth;RL_SEARCH.phases=prevCfg.phases}}
  if(searchRate>0&&typeof RL_SEARCH!=='undefined'&&RL_SEARCH.stats&&RL_SEARCH.stats.byPhase){
    st.searchByPhase={};
    for(const [k,v] of Object.entries(RL_SEARCH.stats.byPhase))st.searchByPhase[k]={calls:v.calls||0,sims:v.sims||0,ms:v.ms||0,wallCapHits:v.wallCapHits||0};
  }
  const b64=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
  const outObj={N:K.length,M:I.length,SD:RL_SD,AD:RL_AD,schema_version:2,stats:st,
    S:b64(Float32Array.from(S)),O:b64(Float32Array.from(O)),I:b64(Int32Array.from(I)),OF:b64(Int32Array.from(OF)),
    K:b64(Int32Array.from(K)),LP:b64(Float32Array.from(LP)),R:b64(Float32Array.from(R)),T:b64(Int32Array.from(T)),GID:b64(Int32Array.from(GID)),SQ:b64(Float32Array.from(SQ)),
    GID64:b64(Uint32Array.from(GID64)),CYCLE:b64(Uint32Array.from(CYCLE)),NETITER:b64(Uint32Array.from(NETITER)),
    SIMS:b64(Uint16Array.from(SIMS)),ROOTQ:b64(Float32Array.from(ROOTQ)),QSTD:b64(Float32Array.from(QSTD)),VPM:b64(Float32Array.from(VPM))};
  if(net&&net.board){outObj.BN=b64(Int32Array.from(BN));outObj.BI=b64(Int32Array.from(BI));outObj.BF=b64(Float32Array.from(BF))}
  if(fcStat.games){st.freeCard=fcStat;outObj.freeGames=freeGames;if(freeSamples.length)outObj.freeSamples=freeSamples}
  if(searchLog.length)outObj.searchLog=searchLog;
  if(confRecords.length)outObj.confRecords=confRecords;
  return outObj;
}
// Win rate of the training net (low temperature) against an AI level, 2 players, seats alternating.
async function rlEval(n=50,level='hard',temp=0.3,oppNet=null,gene=null,oppGene=null,logConfidence=false,vpRange=null){let w=0,l=0,t=0;const confRecords=[];
  for(let g=0;g<n;g++){const me=g%2;const seats=[0,1].map(i=>i===me?rlAgent(RL.train,temp,false,gene):oppNet?rlAgent(oppNet,temp,false,oppGene):makeAI(level));
    if(logConfidence)_rlConfLog=[];
    let out;
    try{out=await simGame(seats,'auto',_rlPickVp(vpRange))}finally{
      if(logConfidence&&_rlConfLog){confRecords.push(_rlAnalyzeConf(_rlConfLog,out?out.winner:null));_rlConfLog=null}
      else _rlConfLog=null;
    }
    if(out.winner==null)t++;else if(out.winner===me)w++;else l++}
  return logConfidence?{w,l,t,confRecords}:{w,l,t}}

/* ---------- v2 Phase 1: Deterministic 4-stream seeded RNG & paired evaluation ---------- */
const _rlOrigRandom=Math.random;
let _rlRng=null;
function _rlMulberry32(a){
  a=a>>>0;
  return function(){
    a=(a+0x6D2B79F5)>>>0;
    let t=Math.imul(a^(a>>>15),1|a);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
function _rlHash32(seed,tag){
  let h=(seed>>>0)^0x811c9dc5;
  for(let i=0;i<tag.length;i++){h^=tag.charCodeAt(i);h=Math.imul(h,0x01000193)}
  return h>>>0;
}
function _rlMakeRngState(gameSeed){
  const s=(gameSeed>>>0)||1;
  return {
    seed:s,
    setup:_rlMulberry32(_rlHash32(s,'setup')),
    deck:[0,1,2,3].map(i=>_rlMulberry32(_rlHash32(s,'deck:'+i))),
    chance:_rlMulberry32(_rlHash32(s,'chance')),
    agent:[0,1,2,3].map(i=>_rlMulberry32(_rlHash32(s,'agent:'+i))),
    stack:[],
    inSetup:false,
    logLines:[],
    buys:[],
  };
}
function _rlWithStream(fnStream,fn){
  if(!_rlRng||!fnStream)return fn();
  _rlRng.stack.push(fnStream);
  try{return fn()}finally{_rlRng.stack.pop()}
}
async function _rlWithStreamAsync(fnStream,fn){
  if(!_rlRng||!fnStream)return fn();
  _rlRng.stack.push(fnStream);
  try{return await fn()}finally{_rlRng.stack.pop()}
}
Math.random=function(){
  if(!_rlRng)return _rlOrigRandom.call(Math);
  if(_rlRng.inSetup){if(typeof G!=='undefined'&&G&&G.round>=1)_rlRng.inSetup=false;else return _rlRng.setup()}
  if(_rlRng.stack.length)return _rlRng.stack[_rlRng.stack.length-1]();
  return _rlRng.chance();
};
{
  if(typeof shuffle==='function'){
    const _sh=shuffle;
    shuffle=function(a){
      if(_rlRng){
        if(typeof G==='undefined'||!G||G.round===0)return _rlWithStream(_rlRng.setup,()=>_sh(a));
        _rlRng.inSetup=false;
        const inSearch=typeof _ismInSearch!=='undefined'&&_ismInSearch;
        if(!inSearch&&G&&G.players){
          for(let i=0;i<G.players.length;i++){
            const pl=G.players[i];
            if(a===pl.deck||a===pl.discard)return _rlWithStream(_rlRng.deck[i],()=>_sh(a));
          }
        }
        if(_rlRng.stack.length)return _sh(a);
        return _rlWithStream(_rlRng.chance,()=>_sh(a));
      }
      return _sh(a);
    };
  }
  if(typeof log==='function'){
    const _lg=log;
    log=function(m){if(_rlRng&&_rlRng.logLines)_rlRng.logLines.push(String(m));return _lg(m)};
  }
  if(typeof placeBought==='function'){
    const _pb=placeBought;
    placeBought=function(p,c){if(_rlRng&&_rlRng.buys&&p&&c)_rlRng.buys.push({pid:p.idx,id:c.id});return _pb(p,c)};
  }
  for(const fn of ['drawShop','drawShopCost','drawPolicy']){
    if(typeof window[fn]==='function'){
      const orig=window[fn];
      window[fn]=function(...args){
        if(_rlRng&&typeof G!=='undefined'&&G&&G.round>=1&&!(typeof _ismInSearch!=='undefined'&&_ismInSearch)){
          return _rlWithStream(_rlRng.chance,()=>orig.apply(this,args));
        }
        return orig.apply(this,args);
      };
    }
  }
  if(typeof applyTool==='function'){
    const _at=applyTool;
    applyTool=async function(...args){
      if(_rlRng&&typeof G!=='undefined'&&G&&G.round>=1&&!(typeof _ismInSearch!=='undefined'&&_ismInSearch)){
        return _rlWithStreamAsync(_rlRng.chance,()=>_at.apply(this,args));
      }
      return _at.apply(this,args);
    };
  }
  const _rp=rlPick;
  rlPick=function(p,type,opts){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_rp(p,type,opts))};
  const _rv=rlVote;
  rlVote=function(p,f){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_rv(p,f))};
  if(typeof ismctsPick==='function'){
    const _ip=ismctsPick;
    ismctsPick=function(type,p,opts,net,gene){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_ip(type,p,opts,net,gene))};
  }
  if(typeof ismctsPickVote==='function'){
    const _ipv=ismctsPickVote;
    ismctsPickVote=function(p,fistAmt,presRec){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_ipv(p,fistAmt,presRec))};
  }
  if(typeof aiStep==='function'){
    const _as=aiStep;
    aiStep=function(mode,p){return _rlWithStreamAsync(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_as(mode,p))};
  }
  if(typeof aiChoose==='function'){
    const _ac=aiChoose;
    aiChoose=function(p,title,options,desc){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_ac(p,title,options,desc))};
  }
  if(typeof aiPickCard==='function'){
    const _apc=aiPickCard;
    aiPickCard=function(p,title,cards,optional,desc){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_apc(p,title,cards,optional,desc))};
  }
  if(typeof aiPickDistrict==='function'){
    const _apd=aiPickDistrict;
    aiPickDistrict=function(p,title,ds,desc){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_apd(p,title,ds,desc))};
  }
  if(typeof aiWantsActivate==='function'){
    const _awa=aiWantsActivate;
    aiWantsActivate=function(c,p,...r){return _rlWithStream(_rlRng&&p?_rlRng.agent[p.idx]:null,()=>_awa(c,p,...r))};
  }
}
function _rlMakeSeat(spec){
  if(spec.kind==='net'){
    const net=spec.net;
    const gene=spec.useBestGene?(spec.gene!==undefined?spec.gene:(net&&net.bestGene)||null):null;
    const a=rlAgent(net,spec.temp??0.0,false,gene);
    a.search=!!spec.search;
    if(spec.persona)a.persona=spec.persona;
    return a;
  }
  return makeAI(spec.level||'hard');
}
// ---- Free-card augmentation ----
// freeCard={rate, weights:{cardId:w}, debug}. Card A is sampled by weights (node side computes 1/sqrt(1+n_buys_csv+times_given), so rarely-seen cards are favoured);
// card B is a DIFFERENT shop card of the same cost chosen uniformly (nearest cost if A's cost has no other card). A goes to a random seat. Eligible cards = the game's shop pool (SHOP_POOL; status 'auto' only when pool==='auto'), never starters/tokens/ai.
function _rlFreePick(fc,pool){
  const elig=SHOP_POOL.filter(k=>CARDS[k]&&!CARDS[k].starter&&!CARDS[k].token&&(pool!=='auto'||CARDS[k].status==='auto'));
  if(elig.length<2)return null;
  const cost=k=>(+CARDS[k].cost)||0,w=fc&&fc.weights||{};
  const wt=elig.map(k=>{const v=+w[k];return v>0?v:1});
  let tot=0;for(const v of wt)tot+=v;let r=Math.random()*tot,ai=0;
  for(let i=0;i<elig.length;i++){r-=wt[i];if(r<=0){ai=i;break}ai=i}
  const A=elig[ai],cA=cost(A);
  let cands=elig.filter(k=>k!==A&&cost(k)===cA);
  if(!cands.length){let best=1e9;for(const k of elig){if(k===A)continue;const d=Math.abs(cost(k)-cA);if(d<best)best=d}cands=elig.filter(k=>k!==A&&Math.abs(cost(k)-cA)===best)}
  const B=cands[Math.floor(Math.random()*cands.length)];
  return {a:A,b:B,cost:cA,costA:cA,costB:cost(B),seatA:Math.random()<0.5?0:1};
}
// Pair mode (freeCard.mode==='pair'): player P gets two different shop cards {X,Y} chosen by weight 1/sqrt(1+pairCount) over ALL unordered shop-card pairs (fc.pairCounts = sparse {"X|Y"(sorted):n}, default 0;
// counts are bumped locally after every pick so a page does not repeat the same pair). The other player Q gets X' (cost(X'), !=X) and Y' (cost(Y'), !=Y, !=X'); nearest-cost fallback as in single mode.
// Returns the single-mode fields too (a=X,b=X',cost=cost(X),seatA=seatP) for backward-compatible logging.
function _rlFreePickPair(fc,pool){
  const elig=SHOP_POOL.filter(k=>CARDS[k]&&!CARDS[k].starter&&!CARDS[k].token&&(pool!=='auto'||CARDS[k].status==='auto'));
  if(elig.length<4)return null;
  const cost=k=>(+CARDS[k].cost)||0,pc=(fc&&fc.pairCounts)||(fc.pairCounts={}),pk=(x,y)=>x<y?x+'|'+y:y+'|'+x;
  const P=[],W=[];let tot=0;
  for(let i=0;i<elig.length;i++)for(let j=i+1;j<elig.length;j++){const w=1/Math.sqrt(1+(pc[pk(elig[i],elig[j])]||0));P.push([i,j]);W.push(w);tot+=w}
  let r=Math.random()*tot,pi=0;for(let i=0;i<W.length;i++){r-=W[i];if(r<=0){pi=i;break}pi=i}
  let X=elig[P[pi][0]],Y=elig[P[pi][1]];if(Math.random()<0.5){const t=X;X=Y;Y=t}
  pc[pk(X,Y)]=(pc[pk(X,Y)]||0)+1;
  const sub=(c,excl)=>{const cc=cost(c);let cands=elig.filter(k=>!excl.includes(k)&&cost(k)===cc);
    if(!cands.length){let best=1e9;for(const k of elig){if(excl.includes(k))continue;const d=Math.abs(cost(k)-cc);if(d<best)best=d}cands=elig.filter(k=>!excl.includes(k)&&Math.abs(cost(k)-cc)===best)}
    return cands[Math.floor(Math.random()*cands.length)]};
  const X2=sub(X,[X]),Y2=sub(Y,[Y,X2]);
  return {mode:'pair',a:X,b:X2,cost:cost(X),costA:cost(X),costB:cost(X2),P:[X,Y],Q:[X2,Y2],costP:[cost(X),cost(Y)],costQ:[cost(X2),cost(Y2)],seatA:Math.random()<0.5?0:1,pairKey:pk(X,Y)};
}
// simGame variant that injects the free cards at deck creation: newGame builds each deck as shuffle(STARTER.map(id=>mk(id,i))) and starts drawing synchronously, so sentinel
// entries (one per free card per player) are appended to STARTER and mk (the game's own card factory: same uid counter) maps the k-th sentinel built for a seat to that seat's k-th free card. Both are restored as soon as the decks exist.
// pick: single mode {a,b,seatA} (seatA gets a); pair mode {mode:'pair',P,Q,seatA} (seatA gets P=[X,Y], other seat gets Q).
function _rlSimGameFree(seats,pool,vp,pick,chk){
  const SEN='__free_card__';
  const free=pick.mode==='pair'?(pick.seatA===0?[pick.P,pick.Q]:[pick.Q,pick.P]):(pick.seatA===0?[[pick.a],[pick.b]]:[[pick.b],[pick.a]]);
  const k=free[0].length,origMk=mk;let done=false;const seen=[0,0];
  const restore=()=>{if(done)return;done=true;mk=origMk;for(let t=0;t<k;t++){const i=STARTER.lastIndexOf(SEN);if(i>=0)STARTER.splice(i,1)}};
  for(let t=0;t<k;t++)STARTER.push(SEN);
  mk=function(id,owner){if(id===SEN){const c=origMk(free[owner][seen[owner]++],owner);if(owner===free.length-1&&seen[owner]>=k)restore();return c}return origMk(id,owner)};
  let pr;
  try{pr=simGame(seats,pool,vp)}finally{restore()}
  // newGame has returned: G is the new game; the first await inside loop() has not run yet. Pre-seed the public card ledger (ismcts.js) with the starting multiset incl. the free cards.
  try{
    const base={};for(const sid of STARTER)base[sid]=(base[sid]||0)+1;
    G.__pubLedger={};G.players.forEach((q,i)=>{const l={...base};for(const f of free[i])l[f]=(l[f]||0)+1;G.__pubLedger[q.idx]=l});
    chk.ok=G.players.every((q,i)=>{const all=[...q.deck,...q.hand,...q.discard];return all.length===STARTER.length+k&&free[i].every(f=>all.filter(c=>c.id===f).length>=1)});
    chk.sizes=G.players.map(q=>q.deck.length+q.hand.length+q.discard.length);
  }catch(e){chk.err=String(e)}
  return pr;
}
// VP-to-win target per game: vpRange=[lo,hi] inclusive uniform ints; null = default 12. Seeded games derive it from the seed (own hash stream, so setup/deck streams are untouched).
function _rlPickVp(vpRange,seed){
  if(!Array.isArray(vpRange)||vpRange.length<2)return undefined;
  const lo=Math.round(+vpRange[0]),hi=Math.round(+vpRange[1]);
  if(!(lo>=1)||!(hi>=lo))return undefined;
  const pLow=vpRange.length>=3?+vpRange[2]:NaN; // optional 3rd element: P(target=lo); rest uniform over lo+1..hi
  const rnd=seed==null?()=>_rlOrigRandom.call(Math):_rlMulberry32(_rlHash32((seed>>>0)||1,'vp'));
  const u=rnd();
  if(pLow>0&&pLow<=1&&hi>lo){if(u<pLow)return lo;const u2=rnd();return lo+1+Math.min(hi-lo-1,Math.floor(u2*(hi-lo)))}
  return lo+Math.min(hi-lo,Math.floor(u*(hi-lo+1)));
}
async function rlPlaySeeded(seats,gameSeed,{pool='auto',searchCfg=null,vpRange=null}={}){
  const prevSearch=(typeof RL_SEARCH!=='undefined')?{
    enabled:RL_SEARCH.enabled,algo:RL_SEARCH.algo,searchDepth:RL_SEARCH.searchDepth,gumbelK:RL_SEARCH.gumbelK,cVisit:RL_SEARCH.cVisit,cScale:RL_SEARCH.cScale,adaptive:RL_SEARCH.adaptive,useGumbelNoise:RL_SEARCH.useGumbelNoise,
    timeBudgetMs:RL_SEARCH.timeBudgetMs,phaseBudgets:RL_SEARCH.phaseBudgets,
    simBudget:RL_SEARCH.simBudget,phaseSimBudgets:RL_SEARCH.phaseSimBudgets,wallCapMult:RL_SEARCH.wallCapMult,
    numDeterminizations:RL_SEARCH.numDeterminizations,itersPerDet:RL_SEARCH.itersPerDet,maxRolloutDepth:RL_SEARCH.maxRolloutDepth,phases:RL_SEARCH.phases
  }:null;
  const rng=_rlMakeRngState(gameSeed);
  rng.inSetup=true;
  _rlRng=rng;
  G=null;
  try{
    if(searchCfg&&typeof RL_SEARCH!=='undefined'){
      RL_SEARCH.resetStats();
      if(searchCfg.enabled!=null)RL_SEARCH.enabled=!!searchCfg.enabled;
      if(searchCfg.algo!=null)RL_SEARCH.algo=searchCfg.algo;
      if(searchCfg.searchDepth!=null)RL_SEARCH.searchDepth=searchCfg.searchDepth;
      if(searchCfg.gumbelK!=null)RL_SEARCH.gumbelK=searchCfg.gumbelK;
      if(searchCfg.cVisit!=null)RL_SEARCH.cVisit=searchCfg.cVisit;
      if(searchCfg.cScale!=null)RL_SEARCH.cScale=searchCfg.cScale;
      if(searchCfg.adaptive!==undefined)RL_SEARCH.adaptive=searchCfg.adaptive||null;
      if(searchCfg.useGumbelNoise!=null)RL_SEARCH.useGumbelNoise=!!searchCfg.useGumbelNoise;
      if(searchCfg.timeBudgetMs!=null)RL_SEARCH.timeBudgetMs=searchCfg.timeBudgetMs;
      if(searchCfg.phaseBudgets!==undefined)RL_SEARCH.phaseBudgets=searchCfg.phaseBudgets;
      if(searchCfg.simBudget!==undefined)RL_SEARCH.simBudget=searchCfg.simBudget;
      if(searchCfg.phaseSimBudgets!==undefined)RL_SEARCH.phaseSimBudgets=searchCfg.phaseSimBudgets;
      if(searchCfg.wallCapMult!=null)RL_SEARCH.wallCapMult=searchCfg.wallCapMult;
      if(searchCfg.numDeterminizations!=null)RL_SEARCH.numDeterminizations=searchCfg.numDeterminizations;
      if(searchCfg.itersPerDet!=null)RL_SEARCH.itersPerDet=searchCfg.itersPerDet;
      if(searchCfg.maxRolloutDepth!=null)RL_SEARCH.maxRolloutDepth=searchCfg.maxRolloutDepth;
      if(Array.isArray(searchCfg.phases))RL_SEARCH.phases=searchCfg.phases;
    }
    const vpT=_rlPickVp(vpRange,rng.seed);
    const out=await simGame(seats,pool,vpT);
    return {
      seed:rng.seed,
      vpWin:vpT||(typeof VP_DEFAULT!=='undefined'?VP_DEFAULT:12),
      winner:out.winner!=null?out.winner:null,
      hung:!!out.hung,
      rounds:G?G.round:0,
      vps:out.players?out.players.map(q=>q.vp||0):[0,0],
      pops:out.players?out.players.map(q=>q.pop||0):[0,0],
      buys:rng.buys.slice(),
      log:rng.logLines.join('\n'),
    };
  }finally{
    _rlRng=null;
    if(prevSearch&&typeof RL_SEARCH!=='undefined'){
      RL_SEARCH.enabled=prevSearch.enabled;RL_SEARCH.algo=prevSearch.algo;RL_SEARCH.searchDepth=prevSearch.searchDepth;RL_SEARCH.gumbelK=prevSearch.gumbelK;RL_SEARCH.cVisit=prevSearch.cVisit;RL_SEARCH.cScale=prevSearch.cScale;RL_SEARCH.adaptive=prevSearch.adaptive||null;RL_SEARCH.useGumbelNoise=prevSearch.useGumbelNoise;
      RL_SEARCH.timeBudgetMs=prevSearch.timeBudgetMs;RL_SEARCH.phaseBudgets=prevSearch.phaseBudgets;
      RL_SEARCH.simBudget=prevSearch.simBudget;RL_SEARCH.phaseSimBudgets=prevSearch.phaseSimBudgets;RL_SEARCH.wallCapMult=prevSearch.wallCapMult;
      RL_SEARCH.numDeterminizations=prevSearch.numDeterminizations;RL_SEARCH.itersPerDet=prevSearch.itersPerDet;
      RL_SEARCH.maxRolloutDepth=prevSearch.maxRolloutDepth;RL_SEARCH.phases=prevSearch.phases;
    }
  }
}
async function rlEvalPairs(seeds,{cand={},opp={},pool='auto',searchCfg=null,vpRange=null}={}){
  const candNet=cand.net||RL.train;
  const oppNet=opp.kind==='scripted'?null:(opp.net||RL.snap||null);
  const candSpec={kind:'net',net:candNet,temp:cand.temp??0.0,useBestGene:cand.useBestGene!==false,gene:cand.gene,search:!!cand.search,persona:cand.persona};
  const oppSpec=oppNet?{kind:'net',net:oppNet,temp:opp.temp??0.0,useBestGene:opp.useBestGene!==false,gene:opp.gene,search:!!opp.search,persona:opp.persona}:{kind:'scripted',level:opp.level||'hard'};
  const pairs=[];
  for(let i=0;i<seeds.length;i++){
    const seed=seeds[i]>>>0;
    const outA=await rlPlaySeeded([_rlMakeSeat(candSpec),_rlMakeSeat(oppSpec)],seed,{pool,searchCfg,vpRange});
    const outB=await rlPlaySeeded([_rlMakeSeat(oppSpec),_rlMakeSeat(candSpec)],seed,{pool,searchCfg,vpRange});
    const winA=outA.winner===0?1:(outA.winner==null?0.5:0);
    const winB=outB.winner===1?1:(outB.winner==null?0.5:0);
    const buysA={},buysB={};
    for(const b of outA.buys)if(b.pid===0)buysA[b.id]=(buysA[b.id]||0)+1;
    for(const b of outB.buys)if(b.pid===1)buysB[b.id]=(buysB[b.id]||0)+1;
    pairs.push({
      seed,
      win_a:winA,
      win_b:winB,
      pair_score:0.5*(winA+winB),
      rounds_a:outA.rounds,
      rounds_b:outB.rounds,
      vp_win:outA.vpWin,
      buys_a_n:outA.buys.filter(b=>b.pid===0).length,
      buys_b_n:outB.buys.filter(b=>b.pid===1).length,
      buys_a:buysA,
      buys_b:buysB,
    });
  }
  return {pairs};
}
