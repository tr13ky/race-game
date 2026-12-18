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
  return s;
}
const RL_SD=71,RL_AD=49;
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
// flags (6) + decision type (7) + vote context (5) = 49
function rlOpt(type,p,{id=null,c=null,d=null,add=0,none=0,cls=0,yes=0,no=0,harm=0,optional=0,amt=null,voteF=null}={}){
  const a=[];rlCardF(a,id,c,p);rlDistF(a,d,p,add);a.push(none,cls,yes,no,harm,optional);
  for(let i=0;i<RL_TYPES.length;i++)a.push(RL_TYPES[i]===type?1:0);
  if(voteF){for(let i=0;i<5;i++)a.push(voteF[i]||0)}else{for(let i=0;i<5;i++)a.push(0)}
  return {id,a,d,c,amt};
}

/* ---------- the network ---------- */
function rlLoad(w){
  if(!w||!w.dims)return null;const {E,H,H2}=w.dims;const oldS=w.dims.S,oldA=w.dims.A;
  if((oldS!==RL_SD&&oldS!==48)||(oldA!==RL_AD&&oldA!==43))return null;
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
  const b1=Float32Array.from(w.b1),emb=Float32Array.from(w.emb);
  n.W1=W1;n.b1=b1;n.W2=Float32Array.from(w.W2);n.b2=Float32Array.from(w.b2);n.w3=Float32Array.from(w.w3);n.b3=w.b3[0];
  // project every card's embedding through the first layer once
  const nc=w.cards.length+1;n.ep=new Float32Array(nc*H);
  for(let k=0;k<nc;k++)for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*emb[k*E+e];n.ep[k*H+h]=t}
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
function rlValue(net,s){
  if(!net||!net.V1)return 0;
  const {S,VH,V1,vb1,v2,vb2}=net;let out=vb2;
  for(let h=0;h<VH;h++){let t=vb1[h];const o=h*S;for(let i=0;i<S;i++)t+=V1[o+i]*s[i];if(t>0)out+=v2[h]*t}
  return out;
}
const rlWP=(net,s)=>Math.max(0,Math.min(1,0.5*(1+Math.max(-1,Math.min(1,rlValue(net,s))))));
let _rlBase=null,_rlH1=null,_rlProjS=null;
function rlLogits(net,s,opts){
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
          sims:RL_SEARCH.lastSims||0,rq:RL_SEARCH.lastQ!=null?RL_SEARCH.lastQ:0.5,qs:RL_SEARCH.lastQStd||0,qg:RL_SEARCH.lastQGap!=null?RL_SEARCH.lastQGap:-1});
      }
      return idx?idx[sk]:sk;
    }
  }
  const z=rlLogits(net,s,opts);
  if(ai.gene)_rlGeneAdjust(p,type,opts,z,ai.gene,s,net);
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
    ai.buf.push({s,o:opts.map(o=>[o.id?(net.ix.get(o.id)||0):0,o.a]),k,lp:lpVal,t:RL_TYPES.indexOf(type),id:chosenId,wp,sq,sims:simsUsed,rq:sq>=-0.5?sq:wp,qs:qStd});
    if(ai.logSearch&&sq>=-0.5&&typeof RL_SEARCH!=='undefined'&&(RL_SEARCH.lastPi||RL_SEARCH.lastVisits)){
      if(!ai.sLog)ai.sLog=[];
      const tgt=(RL_SEARCH.lastPi||RL_SEARCH.lastVisits).slice();
      ai.sLog.push({s:s.slice(),o:opts.map(o=>o.a.slice()),ci:opts.map(o=>o.id?(net.ix.get(o.id)||0):0),vc:tgt,pid:p.idx,ph:RL_TYPES.indexOf(type),turn:G?G.round:0,
        sims:simsUsed,rq:sq,qs:qStd,qg:RL_SEARCH.lastQGap!=null?RL_SEARCH.lastQGap:-1});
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
  const _mk=makeAI;makeAI=function(level,w){if(level==='rl'){const a=_mk('hard');a.level='rl';a.rl=true;a.temp=0.3;a.gene=(typeof RL_WEIGHTS!=='undefined'&&RL_WEIGHTS&&RL_WEIGHTS.meta&&RL_WEIGHTS.meta.bestGene&&RL_WEIGHTS.meta.bestGene.apply)?RL_WEIGHTS.meta.bestGene:null;if(!RL.net)a.rl=false;return a}return _mk(level,w)};
  if(typeof drawNames==='function'){const _dn=drawNames;drawNames=function(){_dn();if(!RL.net)return;
    document.querySelectorAll('select[id^="who"]').forEach((s,idx)=>{const o=document.createElement('option');o.value='rl';o.textContent='AI: Hardest (Champion)';s.insertBefore(o,s.querySelector('option[value="online"]'));if(idx>0)s.value='rl';if(typeof syncSeatAvatarLock==='function')syncSeatAvatarLock(idx)})};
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
async function rlRollout({games=32,mix={self:0.5,hard:0.35,medium:0.05,snap:0.1},sizes={2:1},temp=1,pool='auto',extraRate=0,genes=null,snapProbs=null,searchRate=0,searchBudget=35,searchSimBudget=null,searchPhaseSimBudgets=null,searchWallCapMult=null,searchTempEarly=null,searchTempLate=null,searchTempSwitchRound=null,searchAlgo=null,searchDepth=null,searchRolloutRounds=null,searchGumbelK=null,searchCVisit=null,searchCScale=null,searchDets=4,searchIters=16,searchPhases=null,searchPhaseBudgets=null,logSearch=false,logConfidence=false,runName='gpu1',cycle=0,workerId=0,netIter=0,seeds=null,matchups=null}={}){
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
  const pickK=o=>{let r=Math.random();for(const [k,v] of Object.entries(o)){r-=v;if(r<=0)return k}return Object.keys(o)[0]};
  const gList=Array.isArray(genes)&&genes.length?genes:null;
  const prevCfg=(typeof RL_SEARCH!=='undefined')?{enabled:RL_SEARCH.enabled,algo:RL_SEARCH.algo,searchDepth:RL_SEARCH.searchDepth,gumbelK:RL_SEARCH.gumbelK,cVisit:RL_SEARCH.cVisit,cScale:RL_SEARCH.cScale,useGumbelNoise:RL_SEARCH.useGumbelNoise,budget:RL_SEARCH.timeBudgetMs,phaseBudgets:RL_SEARCH.phaseBudgets,simBudget:RL_SEARCH.simBudget,phaseSimBudgets:RL_SEARCH.phaseSimBudgets,wallCapMult:RL_SEARCH.wallCapMult,tempEarly:RL_SEARCH.tempEarly,tempLate:RL_SEARCH.tempLate,tempSwitchRound:RL_SEARCH.tempSwitchRound,dets:RL_SEARCH.numDeterminizations,iters:RL_SEARCH.itersPerDet,depth:RL_SEARCH.maxRolloutDepth,phases:RL_SEARCH.phases}:null;
  try{
  if(searchRate>0&&typeof RL_SEARCH!=='undefined'){RL_SEARCH.resetStats();if(searchAlgo)RL_SEARCH.algo=searchAlgo;if(searchDepth!=null)RL_SEARCH.searchDepth=searchDepth;if(searchGumbelK!=null)RL_SEARCH.gumbelK=searchGumbelK;if(searchCVisit!=null)RL_SEARCH.cVisit=searchCVisit;if(searchCScale!=null)RL_SEARCH.cScale=searchCScale;RL_SEARCH.timeBudgetMs=searchBudget;RL_SEARCH.phaseBudgets=searchPhaseBudgets||null;RL_SEARCH.simBudget=searchSimBudget!=null?searchSimBudget:null;RL_SEARCH.phaseSimBudgets=searchPhaseSimBudgets||null;if(searchWallCapMult!=null)RL_SEARCH.wallCapMult=searchWallCapMult;RL_SEARCH.tempEarly=searchTempEarly!=null?searchTempEarly:0;RL_SEARCH.tempLate=searchTempLate!=null?searchTempLate:0;RL_SEARCH.tempSwitchRound=searchTempSwitchRound!=null?searchTempSwitchRound:4;RL_SEARCH.numDeterminizations=searchDets;RL_SEARCH.itersPerDet=searchIters;RL_SEARCH.maxRolloutDepth=searchRolloutRounds!=null?searchRolloutRounds:2;if(Array.isArray(searchPhases)&&searchPhases.length)RL_SEARCH.phases=searchPhases}
  for(let g=0;g<games;g++){
    const gameSeed=(Array.isArray(seeds)&&seeds[g]!=null)?(seeds[g]>>>0):((Math.floor(_rlOrigRandom()*4294967295)+1)>>>0);
    const gid64=_rlGameId64(runName,cycle,workerId,gameSeed,g);
    const mSpec=(Array.isArray(matchups)&&matchups[g])?matchups[g]:null;
    const n=mSpec?2:+pickK(sizes),kind=mSpec?mSpec.kind:pickK(mix);const me=mSpec?(mSpec.me||0):Math.floor(Math.random()*n);
    const useExtra=!!(gList&&extraRate>0&&Math.random()<extraRate);
    const useSearch=!!(searchRate>0&&(searchRate>=1||Math.random()<searchRate)&&typeof ismctsPick==='function');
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
      if(kind==='self'){const a=rlAgent(net,temp,true,null);if(logSearch&&searchRate>=1){a.search=true;a.logSearch=true}else a.search=false;return a}
      if(kind==='league'){const a=Math.random()<0.72?rlAgent(net,temp,false):rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      if(kind==='snap'){const a=rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      return makeAI(kind==='medium'?'medium':(kind==='overthrow'?'overthrow':'hard'));
    });
    if(logConfidence&&n===2)_rlConfLog=[];
    let out;
    try{
      if(Array.isArray(seeds)&&seeds[g]!=null){out=await rlPlaySeeded(seats,gameSeed,{pool})}
      else{out=await simGame(seats,pool)}
    }finally{
      if(logConfidence&&n===2&&_rlConfLog){confRecords.push(_rlAnalyzeConf(_rlConfLog,out?out.winner:null));_rlConfLog=null}
      else _rlConfLog=null;
    }
    st.games++;st.rounds+=out.rounds||(G?G.round:0);if(out.hung)st.hung++;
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
      if(i===me&&kind!=='self'){st.decided+=out.winner!=null?1:0;if(out.winner===i)st.wins++;if(kind==='hard'&&n===2){st.vsHard[1]++;if(out.winner===i)st.vsHard[0]++}}
      // Compute Coachless-style WPA per card action and companion-pair synergy WPA (especially from One-Trick probes)
      const ownedCards=new Set();
      for(let bi=0;bi<a.buf.length;bi++){const d=a.buf[bi];
        for(let q=0;q<d.s.length;q++)S.push(d.s[q]);K.push(d.k);LP.push(d.lp);R.push(r);T.push(d.t);GID.push(g*4+i);SQ.push(d.sq!=null?d.sq:-2);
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
          sl.z=z;sl.gid64=gid64;sl.cyc=cycle>>>0;sl.ni=netIter>>>0;sl.vpm=vpMargin;
          searchLog.push(sl);
        }
        a.sLog=[];
      }
      st.dec+=a.buf.length;a.buf=[]});
  }
  }finally{if(prevCfg&&typeof RL_SEARCH!=='undefined'){RL_SEARCH.enabled=prevCfg.enabled;RL_SEARCH.algo=prevCfg.algo;RL_SEARCH.searchDepth=prevCfg.searchDepth;RL_SEARCH.gumbelK=prevCfg.gumbelK;RL_SEARCH.cVisit=prevCfg.cVisit;RL_SEARCH.cScale=prevCfg.cScale;RL_SEARCH.useGumbelNoise=prevCfg.useGumbelNoise;RL_SEARCH.timeBudgetMs=prevCfg.budget;RL_SEARCH.phaseBudgets=prevCfg.phaseBudgets;RL_SEARCH.simBudget=prevCfg.simBudget;RL_SEARCH.phaseSimBudgets=prevCfg.phaseSimBudgets;RL_SEARCH.wallCapMult=prevCfg.wallCapMult;RL_SEARCH.tempEarly=prevCfg.tempEarly;RL_SEARCH.tempLate=prevCfg.tempLate;RL_SEARCH.tempSwitchRound=prevCfg.tempSwitchRound;RL_SEARCH.numDeterminizations=prevCfg.dets;RL_SEARCH.itersPerDet=prevCfg.iters;RL_SEARCH.maxRolloutDepth=prevCfg.depth;RL_SEARCH.phases=prevCfg.phases}}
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
  if(searchLog.length)outObj.searchLog=searchLog;
  if(confRecords.length)outObj.confRecords=confRecords;
  return outObj;
}
// Win rate of the training net (low temperature) against an AI level, 2 players, seats alternating.
async function rlEval(n=50,level='hard',temp=0.3,oppNet=null,gene=null,oppGene=null,logConfidence=false){let w=0,l=0,t=0;const confRecords=[];
  for(let g=0;g<n;g++){const me=g%2;const seats=[0,1].map(i=>i===me?rlAgent(RL.train,temp,false,gene):oppNet?rlAgent(oppNet,temp,false,oppGene):makeAI(level));
    if(logConfidence)_rlConfLog=[];
    let out;
    try{out=await simGame(seats,'auto')}finally{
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
    return a;
  }
  return makeAI(spec.level||'hard');
}
async function rlPlaySeeded(seats,gameSeed,{pool='auto',searchCfg=null}={}){
  const prevSearch=(typeof RL_SEARCH!=='undefined')?{
    enabled:RL_SEARCH.enabled,timeBudgetMs:RL_SEARCH.timeBudgetMs,phaseBudgets:RL_SEARCH.phaseBudgets,
    simBudget:RL_SEARCH.simBudget,phaseSimBudgets:RL_SEARCH.phaseSimBudgets,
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
      if(searchCfg.timeBudgetMs!=null)RL_SEARCH.timeBudgetMs=searchCfg.timeBudgetMs;
      if(searchCfg.phaseBudgets!==undefined)RL_SEARCH.phaseBudgets=searchCfg.phaseBudgets;
      if(searchCfg.simBudget!==undefined)RL_SEARCH.simBudget=searchCfg.simBudget;
      if(searchCfg.phaseSimBudgets!==undefined)RL_SEARCH.phaseSimBudgets=searchCfg.phaseSimBudgets;
      if(searchCfg.numDeterminizations!=null)RL_SEARCH.numDeterminizations=searchCfg.numDeterminizations;
      if(searchCfg.itersPerDet!=null)RL_SEARCH.itersPerDet=searchCfg.itersPerDet;
      if(searchCfg.maxRolloutDepth!=null)RL_SEARCH.maxRolloutDepth=searchCfg.maxRolloutDepth;
      if(Array.isArray(searchCfg.phases))RL_SEARCH.phases=searchCfg.phases;
    }
    const out=await simGame(seats,pool);
    return {
      seed:rng.seed,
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
      RL_SEARCH.enabled=prevSearch.enabled;RL_SEARCH.timeBudgetMs=prevSearch.timeBudgetMs;RL_SEARCH.phaseBudgets=prevSearch.phaseBudgets;
      RL_SEARCH.simBudget=prevSearch.simBudget;RL_SEARCH.phaseSimBudgets=prevSearch.phaseSimBudgets;
      RL_SEARCH.numDeterminizations=prevSearch.numDeterminizations;RL_SEARCH.itersPerDet=prevSearch.itersPerDet;
      RL_SEARCH.maxRolloutDepth=prevSearch.maxRolloutDepth;RL_SEARCH.phases=prevSearch.phases;
    }
  }
}
async function rlEvalPairs(seeds,{cand={},opp={},pool='auto',searchCfg=null}={}){
  const candNet=cand.net||RL.train;
  const oppNet=opp.kind==='scripted'?null:(opp.net||RL.snap||null);
  const candSpec={kind:'net',net:candNet,temp:cand.temp??0.0,useBestGene:cand.useBestGene!==false,gene:cand.gene,search:!!cand.search};
  const oppSpec=oppNet?{kind:'net',net:oppNet,temp:opp.temp??0.0,useBestGene:opp.useBestGene!==false,gene:opp.gene,search:!!opp.search}:{kind:'scripted',level:opp.level||'hard'};
  const pairs=[];
  for(let i=0;i<seeds.length;i++){
    const seed=seeds[i]>>>0;
    const outA=await rlPlaySeeded([_rlMakeSeat(candSpec),_rlMakeSeat(oppSpec)],seed,{pool,searchCfg});
    const outB=await rlPlaySeeded([_rlMakeSeat(oppSpec),_rlMakeSeat(candSpec)],seed,{pool,searchCfg});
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
      buys_a_n:outA.buys.filter(b=>b.pid===0).length,
      buys_b_n:outB.buys.filter(b=>b.pid===1).length,
      buys_a:buysA,
      buys_b:buysB,
    });
  }
  return {pairs};
}
