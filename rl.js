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
const rlVW=()=>typeof vpWin==='function'?vpWin():(typeof VP_DEFAULT!=='undefined'?VP_DEFAULT:(typeof VP_WIN!=='undefined'?VP_WIN:15));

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
  rlStratState(s,p);
  rlIdeaState(s,p);
  rlBlindState(s,p);
  s.board=rlBoard(p);
  return s;
}
/* ---------- cf2/cf7 board view: one token per card VISIBLE to p (public or own information only) ----------
   s.board = {n, I:[card id | null = identity hidden], F: Float32Array(RL_BMAXT*RL_BTF)}; set by rlState, used only by "board" (cf2+) nets.
   Token slots: 0..7 zone one-hot (own hand, own district card, opp district card, shop, own classified, opp classified, opp hand revealed to p,
   own deck+discard grouped by id) | 8..10 district | 11 faceUp | 12 identity hidden | 13 atk/5 | 14 votes/3 | 15 entrenched | 16 silenced
   | 17 copies/4 | 18 shop card affordable | 19 activated | 20 my.top (known) | 21 opp.discard (grouped) | 22 my.purged (grouped) | 23 opp.purged (grouped).
   RL_BT_VERSION=2 (cf7). */
const RL_BT_VERSION=2,RL_BTF=24,RL_BMAXT=64;
function rlBoard(p){
  const I=[],F=new Float32Array(RL_BMAXT*RL_BTF);let n=0;
  const see=c=>c.owner===p.idx||(typeof canSee==='function'&&canSee(c,p.idx));
  const tok=(zone,id,copies)=>{if(n>=RL_BMAXT)return -1;const o=n*RL_BTF;F[o+zone]=1;F[o+17]=copies/4;I.push(id&&CARDS[id]?id:null);if(!id)F[o+12]=1;n++;return o};
  const tokGrouped=(zone,arr)=>{if(!arr||!arr.length)return;const m=new Map();for(const c of arr)if(c&&c.id)m.set(c.id,(m.get(c.id)||0)+1);for(const id of [...m.keys()].sort())tok(zone,id,m.get(id))};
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
  // cf7 public/known board tokens: known top of own deck, opp discard, own/opp purged (grouped & sorted)
  const topD=p.deck&&p.deck.length?p.deck[p.deck.length-1]:null;
  const topKn=topD&&(topD.__publicTop!=null||(topD.__knownTopBy==null?topD.__knownTop!=null:topD.__knownTopBy===p.idx)||(typeof seesHidden==='function'&&seesHidden(p.idx)));
  if(topKn&&topD.id)tok(20,topD.id,1);
  const opp=G.players.find(q=>q!==p);
  if(opp)tokGrouped(21,opp.discard);
  tokGrouped(22,p.purged);
  if(opp)tokGrouped(23,opp.purged);
  return {n,I,F};
}
/* ---------- strategic inputs (2026-12-23): policies, opponent/own deck cycle, classified timing, game end ----------
   Everything here is computed from what the deciding player may legally know: public zones (discard, purge, face-up cards),
   public sizes, the public ledger of gains (ismcts.js), cards publicly marked as top of a deck, and the player's own cards.
   State features are appended after S[70], option features after A[52]; old weights are zero-padded on load, so they are
   inert until a "strat" net (w.strat) is trained. Names of every appended feature: RL_SX_NAMES / RL_AX_NAMES. */
const RL_S0=71,RL_A0=53;
const RL_PCOL=['Fascist','Foreigner','Corporate','Conspiracy','Progressive'];
const RL_PTRIG=['turnStart','phaseEnd','controllerPhaseEnd','electionStart','persistent'];
const RL_PRES=['money','pop','votes','atk','cards','units'];
const RL_PREC=['controller','nonController','leastVP','mostVP','everyone'];
const RL_PMODS=['entrench','shopSlots','enterGain','grantAct','enterAtk','keepVotes','playLimit','freeClassified','gainFaction','extraAct','controlByPop','noChoose','corpCap','stripEntrench'];
const RL_POFAC=['playLimit','enterAtk','enterGain','entrench','freeClassified','corpCap','extraAct','other']; // option view of the mods
const RL_NPOL=29; // policy ids 0 (none) .. 28
const RL_POOL=['atk','votes','pop','money','cost','disrupt'];
const RL_NX=['atk','votes','pop','money','disrupt','bought','knownFrac','exact'];
const RL_CS=['unit','atk','cost','pop','votes','hasAct',...RL_FACS.map(f=>'fac'+f),'oneShot','reactive','silence','disrupt','draw','money','entrench'];
const RL_SX_NAMES=(()=>{const n=[];
  for(let d=0;d<3;d++){const q=['present',...RL_PCOL.map(x=>'colour'+x),'corpYieldMoney','corpYieldPop','corpYieldAtk','corpYieldVotes',...RL_PTRIG.map(x=>'trig_'+x),...RL_PRES.map(x=>'gives_'+x),...RL_PREC.map(x=>'to_'+x),...RL_PMODS.map(x=>'mod_'+x),'magnitude',...RL_FACS.slice(0,6).map(x=>'cares'+x),'benefitsMe','benefitsOpp','netBenefit','myFacShare','oppFacShare',...Array.from({length:RL_NPOL},(_,i)=>'policyId'+i)];n.push(...q.map(x=>'d'+d+'.'+x))}
  n.push('vp.diff','vp.ahead','vp.behind','vp.target','vp.myToGo','vp.oppToGo','vp.myRate','vp.oppRate','end.roundsLeft','end.lastRoundLikely','end.iCanFinish','end.oppCanFinish');
  n.push('opp.bought','opp.purged','opp.library','opp.unseen','opp.discard','opp.shuffleSoon','opp.cardsToShuffle','opp.knownTop');
  n.push(...RL_POOL.map(x=>'opp.pool_'+x));
  n.push('opp.hand_n','opp.hand_atk','opp.hand_votes','opp.hand_pop','opp.hand_money','opp.hand_disrupt','opp.hand_exact');
  n.push(...RL_NX.map(x=>'opp.next_'+x),...RL_FACS.map(x=>'opp.share'+x));
  n.push('my.shuffleSoon','my.cardsToShuffle','my.knownTop',...RL_POOL.map(x=>'my.pool_'+x),...RL_NX.map(x=>'my.next_'+x));
  for(let k=0;k<2;k++)n.push(...['present',...RL_CS,'canPlayNow','held'].map(x=>'cls'+k+'.'+x));
  n.push('opp.clsHeldMax','opp.clsHeldMin');
  return n})();
const RL_AX_NAMES=['stratDecision','hardAIPick',...RL_PRES.map(x=>'pol.gives_'+x),'pol.benefitsMe','pol.benefitsOpp','pol.netBenefit',...RL_POFAC.map(x=>'pol.mod_'+x),'pol.myFacShare','pol.oppFacShare',
  'oldPol.benefitsMe','oldPol.benefitsOpp','oldPol.netBenefit','oldPol.present','polD0','polD1','polD2','polDiscard','polD.myPower','polD.oppPower','polD.ctlMe','polD.ctlOpp','polD.myCorps','polD.oppCorps','vp.diff','vp.ahead',
  'fac.cares','fac.myShare','fac.oppShare','fac.against','cls.play','cls.pass','cls.held','cls.canPlayNow','end.roundsLeft','end.lastRoundLikely','card.oneShot','card.reactive','card.reactiveXroundsLeft','card.scoresXlastRound'];
/* idea inputs (2026-12-23, reports/ideas-features-2026-12-23.md), appended after the strategic ones; same zero-padding rule */
const RL_TAGH=['corp','draw','move','enter','ent','atkBuff','manip','playTop'];
const RL_EL=['myVotes','oppVotes','margin','presMe','presOpp','myLocal','oppLocal','myOver','oppOver','iWin','oppWins'];
const RL_IX_NAMES=(()=>{const n=[],D=(pre,l)=>{for(let d=0;d<3;d++)n.push(...l.map(x=>'d'+d+'.'+pre+x))};
  D('pend.',['n','atk','votes','pop']);n.push('pend.popTotal','pend.popUp3','pend.popDown3');
  n.push(...['atk','votes','pop','disrupt','draw','money','units','acts','reactive','silence','entrench','maxAtk','maxVotes',...RL_FACS.map(f=>'fac'+f),...RL_TAGH.map(t=>'tag_'+t)].map(x=>'hand.'+x));
  D('fd.',['n','atk','votes','gap']);
  for(const v of ['now','proj'])n.push(...RL_EL.map(x=>'elec.'+v+'.'+x));
  n.push('elec.myOneAway','elec.oppOneAway','elec.myCanOverthrow','elec.oppCanOverthrow');
  for(let d=0;d<3;d++)for(const s of ['my','opp'])n.push(...['acts','kill','silence','move','entrench','voteCards'].map(x=>'d'+d+'.board.'+s+'.'+x));
  D('corp.',['my','opp','myReady','oppReady','free']);
  for(let t=1;t<=3;t++)n.push(...['n','bestAtk','bestVotes','draw','disrupt','corp','act'].map(x=>'shop'+t+'.'+x));
  n.push('shop.myAffordable','shop.oppAffordable');
  for(const z of ['hand','cls','down'])n.push(...['reactive','silence','kill'].map(x=>'threat.'+z+'.'+x));
  n.push(...['layShare0','layShare1','layShare2','layAtkRate','presRatio','clsAtkRate','clsDisruptRate','clsLateRate','layN','voteN','clsN'].map(x=>'tend.'+x));
  for(const w of ['last','cur'])n.push(...['buys','buyAtk','buyVotes','buyCost','buyDisrupt','buyReactive'].map(x=>w+'.opp.'+x));
  n.push('last.myKilled','last.mySilenced','cur.myKilled','cur.mySilenced','last.oppKilled','last.oppSilenced','last.oppVoteShare','last.oppVoteLocal','last.oppVoted','last.oppPlayD0','last.oppPlayD1','last.oppPlayD2');
  return n})();
const RL_IA_NAMES=['pend.atk','pend.votes','pend.pop','pend.myPower','pend.gap','pend.popUp3','pend.popDown3','fd.n','fd.atk','fd.gap',
  'elec.margin','elec.presMe','elec.ctlMe','elec.iWin','elec.myGain','vote.canWin','vote.vpAfter',
  'd.myActs','d.oppActs','d.oppKillSil','d.oppEnt','card.kill','card.move','card.silence','d.myCorps','d.oppCorps','d.freeSlots','d.corpCardFree',
  'buy.moneyLeft','buy.oppAfford','buy.oppSyn','buy.moreAfford','pass.bestAtk','pass.bestVotes','buy.isSlot','buy.slotD0','buy.slotD1','buy.slotD2',
  'handSyn.sum','handSyn.max','handSyn.min','distSyn.sum','distSyn.max','distSyn.min','hand.facMate','hand.restAtk','hand.restVotes',
  'act.silenceRisk','act.reactiveRisk','act.killRisk','lay.killRisk','lay.silenceRisk','tend.layShare','vote.vsExpected','vote.beatsExpected'];
const RL_SS=RL_S0+RL_SX_NAMES.length,RL_AS=RL_A0+RL_AX_NAMES.length; // widths of the nets with strategic but no idea inputs (cf3)
// target-effect option inputs (2026-12-24, cf5): what the targeting effect does and whose card the target is. Appended after the idea inputs.
const RL_TE_EFF=['kill','purge','hand','top','classify','move','silence','swap','buff','vote','debuff','play','other'];
const RL_TA_NAMES=[...RL_TE_EFF.map(e=>'eff.'+e),'eff.harm','tgt.mine','tgt.mineBad','tgt.oppBad','tgt.inPlay','tgt.atk','tgt.votes','tgt.ent','tgt.flip','tgt.starter'];
// generic choice option inputs (2026-12-24, cf5b): decisions the scripted bot used to make (choose-one modes, hand discards, shop refresh, ...). Appended after the target-effect inputs.
const RL_CA_KINDS=['chooseOne','handCard','refresh','shopPlay','corpYield','voteSpend','activateWhich','player','yesno','actOrder','other'];
const RL_CA_NAMES=[...RL_CA_KINDS.map(k=>'ch.'+k),'ch.hard','ch.n','ch.idx','oc.unit','oc.atk','oc.cost','oc.pop','oc.votes','oc.act','oc.disrupt','oc.draw','oc.money','oc.ent','oc.starter','oc.mine',
  'lb.kill','lb.move','lb.classify','lb.money','lb.draw','lb.vote','lb.atk','lb.corp','lb.buy','lb.silence','lb.pop','pl.me','pl.vpDiff','pl.leader','vs.local','vs.ent','yn.yes','ch.none'];
const RL_BA_NAMES=['opt.sharesType','opt.units3After','opt.stackHitBySrc','opt.clsAge','opt.dynAtkDiff','opt.dynVotesDiff','opt.debaterTrap','opt.tgtKillPurge','opt.tgtControl','opt.tgtToMe',
  'ch.wager','ch.wagerFrac','ch.wagerHits10','ch.wagerBeatsOpp','ch.wagerCardVal','ch.wagerCardVotes','ch.wagerCardAtk',
  'ch.cyMoney','ch.cyPop','ch.cyAtk','ch.cyVotes','ch.faction','ch.facOwnFrac','ch.corpMove','ch.deepState','ch.cardName',
  'opt.hitsMinus10','opt.crossesDownHit3','opt.crossesUpHit3',
  'ch.dsToHand','ch.dsToDiscard','ch.dsToPurge','ch.dsToTop','ch.dsToClassified',
  'stack.isKillPurge','stack.isSilence','stack.isDiscard','stack.isControl','stack.isMove','stack.isVotes','stack.isPop','stack.srcCardVal','stack.hitsMyStrong'];
const RL_BX_NAMES=(()=>{const n=[];for(let d=0;d<3;d++)n.push(`d${d}.unitsFrac`,`d${d}.unitsGe3`,`d${d}.popDiff`,`d${d}.votesStay`,`d${d}.slotLeft`);
  n.push('my.purgeCount','opp.purgeCount','my.purgeVotes','opp.purgeVotes','my.discardCount','my.discardUnits','opp.discardUnits','stack.active','stack.hitsMe','game.noTgtUnits','my.corpChoice','my.hasDeepState','my.topKnownVotes');return n})();
const RL_CA_HARD=RL_CA_KINDS.length; // index of ch.hard inside the block
const RL_SX=RL_SX_NAMES.length,RL_AX=RL_AX_NAMES.length,RL_IX=RL_IX_NAMES.length,RL_IA=RL_IA_NAMES.length,RL_TA=RL_TA_NAMES.length,RL_CA=RL_CA_NAMES.length,RL_BX=RL_BX_NAMES.length,RL_BA=RL_BA_NAMES.length;
const RL_S_CF5=RL_SS+RL_IX,RL_AI=RL_AS+RL_IA,RL_AT=RL_AI+RL_TA,RL_A_CF5B=RL_AT+RL_CA,RL_A_CF6=RL_A_CF5B+26;
const RL_SD=RL_S_CF5+RL_BX,RL_AD=RL_A_CF5B+RL_BA; // RL_AI = cf4, RL_AT = cf5, RL_S_CF5/RL_A_CF5B = cf5b, RL_A_CF6 = cf6, RL_SD/RL_AD = cf7
const RL_HARD_COL=RL_A0+1,RL_STRAT_COL=RL_A0,RL_ID_DIM=8,RL_HARD_PRIOR=2.5;

// ---- per-card facts (cached per compiled rule object, so card edits are picked up) ----
const _rlInfo=new WeakMap();
function rlCardInfo(id){
  const d=CARDS[id];if(!d)return null;const key=d.rule||d;let x=_rlInfo.get(key);if(x)return x;
  const js=JSON.stringify((d.rule&&d.rule.abilities)||[]),tg=_rlCardTags(d)||{},fs=d.factions||[],txt=String(d.auto||'');
  const care=[],anti=[];
  for(const f of RL_FACS){
    const not=new RegExp('"notFaction":"'+f+'"').test(js)||new RegExp('non-'+f,'i').test(txt);
    if(new RegExp('"g?faction":"'+f+'"').test(js)||(!not&&new RegExp('\\b'+f+'\\b').test(txt)))care.push(f);
    if(not)anti.push(f)}
  x={unit:d.atk!=null?1:0,atk:typeof d.atk==='number'?d.atk:0,cost:+d.cost||0,pop:+d.pop||0,votes:(d.rule&&d.rule.votes)||d.votes||0,act:d.act?1:0,facs:fs,care,anti,
    oneShot:/"a":"purgeSelf"|"a":"purge","tgt":"self"|"tgt":"self","to":"purge"|"to":"purge","tgt":"self"/.test(js)?1:0,
    silence:/"a":"silence"/.test(js)?1:0,reactive:/"a":"silence"|"event":"(targeted|playerTargeted|activated|classifiedPlayed)"/.test(js)?1:0,
    disrupt:tg.disrupt?1:0,draw:tg.draw?1:0,money:(tg.moneyGain||tg.extraBuy||tg.corp)?1:0,ent:tg.ent?1:0};
  x.cs=[x.unit,x.atk/5,x.cost/6,x.pop/5,x.votes/3,x.act,...RL_FACS.map(f=>fs.includes(f)?1:0),x.oneShot,x.reactive,x.silence,x.disrupt,x.draw,x.money,x.ent];
  _rlInfo.set(key,x);return x;
}

// ---- policies: parsed from the rule data (data/policies.js) ----
const _rlPolInfo=new WeakMap();
function rlPolInfo(P){
  const def0=P&&!P.none&&typeof POLDEFS!=='undefined'?POLDEFS[P.id]:null;if(!def0)return null;
  let x=_rlPolInfo.get(def0.rule);if(x)return x;
  const abs=def0.rule.abilities||[],res=new Set(),rec=new Set(),mods=new Set(),trig=new Set(),care=new Set();let mag=0,harm=false,who=null;
  const faccare=s=>{const re=/"g?faction":"([A-Za-z]+)"|"gfac":"([A-Za-z]+)"/g;let m;while((m=re.exec(s)))care.add(m[1]||m[2])};
  faccare(JSON.stringify(abs));
  const walk=steps=>{for(const s of steps||[]){if(!s)continue;
    if(s.res)res.add(s.res);
    if(s.a==='createCard'){res.add('units');harm=true}
    if(s.a==='moveZone'||s.a==='swap'||s.a==='toZone')res.add('cards');
    if(s.a==='modify'&&s.stat==='atk')res.add('atk');
    if(s.a==='gain'&&s.res)mag=Math.max(mag,+s.n||1);
    if(s.who==='leastVP'||s.who==='mostVP'||s.who==='nonCtl')who=s.who;
    walk(s.do)}};
  for(const a of abs){
    trig.add(a.on);
    if(a.on==='persistent'){mods.add(a.mod);if(a.mod==='enterAtk')res.add('atk');if(a.mod==='enterGain'&&a.res)res.add(a.res);if(a.mod==='shopSlots')res.add('cards');mag=Math.max(mag,+a.n||0);
      if(a.who==='leastVP'||a.who==='mostVP')rec.add(a.who);else rec.add(a.mod==='shopSlots'?'controller':'everyone')}
    else{who=null;walk(a.do);
      if(a.on==='controllerPhaseEnd')rec.add('controller');else rec.add(who==='nonCtl'?'nonController':who||'everyone')}
  }
  const PF=typeof PFAC!=='undefined'?PFAC:{},y=P.yield||(PF[P.f]&&PF[P.f].yield)||null;
  const vec=[1,...RL_PCOL.map(f=>P.f===f?1:0),...['money','pop','atk','votes'].map(r=>y&&y.res===r?y.n/2:0),...RL_PTRIG.map(t=>trig.has(t)?1:0),
    ...RL_PRES.map(r=>res.has(r)?1:0),...RL_PREC.map(r=>rec.has(r)?1:0),...RL_PMODS.map(m=>mods.has(m)?1:0),Math.min(1,mag/2),...RL_FACS.slice(0,6).map(f=>care.has(f)?1:0)];
  x={vec,res:RL_PRES.map(r=>res.has(r)?1:0),rec,mods,care:[...care],val:harm?-1:1,atkFac:(abs.find(a=>a.mod==='enterAtk')||{}).faction||null,gainFac:(abs.find(a=>a.mod==='enterGain')||{}).faction||null,entFac:(abs.find(a=>a.mod==='entrench')||{}).faction||null};
  _rlPolInfo.set(def0.rule,x);return x;
}
const _rlLeadOpp=p=>{let o=null;for(const q of G.players){if(q===p)continue;if(!o||q.vp>o.vp||(q.vp===o.vp&&q.pop>o.pop))o=q}return o};
// does the policy of District d reach player q right now (current VP / control)?
function _rlPolReaches(x,d,q){
  if(!q)return 0;let hit=0;const ctl=_rlDSnap?_rlDSnap[d][2]:controller(d);
  for(const r of x.rec){
    if(r==='controller')hit|=ctl===q.idx?1:0;
    else if(r==='nonController')hit|=ctl!==q.idx?1:0;
    else if(r==='leastVP')hit|=q.vp===Math.min(...G.players.map(z=>z.vp))?1:0;
    else if(r==='mostVP')hit|=q.vp===Math.max(...G.players.map(z=>z.vp))?1:0;
    else hit=1}
  return hit;
}
function _rlPolBenefit(x,d,me,opp){const a=x.val*_rlPolReaches(x,d,me),b=x.val*_rlPolReaches(x,d,opp);return [a,b,(a-b)/2]}

// ---- public card accounting ----
const _rlStarterCounts=()=>{const m=new Map();for(const id of STARTER)m.set(id,(m.get(id)||0)+1);return m};
const _rlBump=(m,id,n=1)=>m.set(id,(m.get(id)||0)+n);
const _rlSum=m=>{let n=0;for(const v of m.values())n+=v;return n};
const _rlTopKnown=(c,obs)=>c.__publicTop!=null||(obs!=null&&c.__knownTop!=null&&(c.__knownTopBy==null||c.__knownTopBy===obs))||(obs!=null&&!!c.rev&&canSee(c,obs))||(obs==null&&!!(c.rev&&c.rev.all));
// Cards q owns (starter + public gains - purge pile), and the ones whose whereabouts are not visible to `obs` (null = nobody in particular).
function rlPublicCards(q,obs=null){
  const ledger=G.__pubLedger&&G.__pubLedger[q.idx];
  const lib=ledger?new Map(Object.entries(ledger)):_rlStarterCounts();
  const gained=Math.max(0,_rlSum(lib)-STARTER.length);
  for(const c of q.purged)_rlBump(lib,c.id,-1);
  const U=new Map(lib),vis=c=>_rlBump(U,c.id,-1);
  const sees=c=>obs!=null&&(c.rev||seesHidden(obs))&&canSee(c,obs);
  const discard=[],play=[],known=[];let facedown=0,handN=0,clsN=0;const handSeen=[];
  for(const c of q.discard){vis(c);discard.push(c.id)}
  for(const c of q.hand){if(sees(c)){vis(c);handSeen.push(c.id)}else handN++}
  for(const c of q.classified){if(sees(c))vis(c);else clsN++}
  let top=true;
  for(let i=q.deck.length-1;i>=0;i--){const c=q.deck[i];if(_rlTopKnown(c,obs)||(i===q.deck.length-1&&sees(c))){vis(c);if(top)known.push(c.id)}else top=false}
  let deckSeen=0;for(const c of q.deck)if(_rlTopKnown(c,obs))deckSeen++;
  for(const D of G.districts)for(const c of D.cards)if((c.retTo??c.owner)===q.idx){
    if(c.faceUp||sees(c)){vis(c);play.push(c.id)}else facedown++}
  for(const [id,n] of U)if(n<=0)U.delete(id);
  for(const [id,n] of lib)if(n<=0)lib.delete(id);
  return {lib,gained,purged:q.purged.length,U,discard,play,known,facedown,handN,clsN,handSeen,deckUnk:Math.max(0,q.deck.length-deckSeen)};
}
// Cards guaranteed to be in an opponent's hand: recorded at the draw that emptied their (publicly known) deck.
{
  if(typeof drawCards==='function'){const _dc=drawCards;drawCards=function(p,n){
    try{if(G){
      if(!G.__vpH)G.__vpH={};if(!G.__vpH[G.round])G.__vpH[G.round]=G.players.map(q=>q.vp);
      {const H=_rlHistory();if(H&&!H.pat[G.round])H.pat[G.round]=G.players.map(q=>{const o=G.oppPat&&G.oppPat[q.idx];return o?{layD:o.layD.slice(),voteFist:o.voteFist,votePres:o.votePres,voteN:o.voteN}:{layD:[0,0,0],voteFist:0,votePres:0,voteN:0}})}
      if(p.deck.length&&p.deck.length<n&&p.discard.length){const x=rlPublicCards(p,null),other=x.handN+x.clsN+x.facedown,sure={};
        for(const [id,c] of x.U){const s=c-other;if(s>0)sure[id]=s}
        for(const id of x.known)sure[id]=(sure[id]||0)+1;
        p.__sure=sure;p.__sureR=G.round}
    }}catch(e){if(typeof console!=='undefined')console.error('rl draw tracker',e)}
    return _dc.apply(this,arguments)};}
  if(typeof layTo==='function'){const _lt=layTo;layTo=function(target){const r=_lt.apply(this,arguments);
    if(target==='classified'&&G)for(const q of G.players)for(const c of q.classified)rlClsHeld(c);return r};}
}
function rlClsHeld(c){const z=c.zgen||0;if(c.__clsAt==null||c.__clsZ!==z){c.__clsAt=G.round;c.__clsZ=z}return Math.max(0,G.round-c.__clsAt)}
// sums of [atk,votes,pop,money,cost,disrupt,bought(non-starter)] over a multiset
function _rlStats(entries){const s=[0,0,0,0,0,0,0];let n=0;
  for(const [id,k] of entries){const x=rlCardInfo(id);if(!x||k<=0)continue;n+=k;s[0]+=k*x.atk;s[1]+=k*x.votes;s[2]+=k*x.pop;s[3]+=k*x.money;s[4]+=k*x.cost;s[5]+=k*x.disrupt;if(!CARDS[id].starter)s[6]+=k}
  return {s,n}}
const _rlCount=ids=>{const m=new Map();for(const id of ids)_rlBump(m,id);return m};
const _rlMeanAdd=(acc,entries,k)=>{if(k<=0)return 0;const {s,n}=_rlStats(entries);if(!n)return 0;for(let i=0;i<7;i++)acc[i]+=k*s[i]/n;return k};
/* The deck model of player q as seen by `me` (q===me: own cards, so the deck's composition is exact):
   hand = the cards q holds now (null for me), next = the next 5-card draw. `certain` lists ids that must be in it. */
function rlDeckModel(q,me){
  const own=q===me;let pool,known=[],nonDeck=0,deckUnk,reshuffle=[],hidden=0,x=null,lib;
  if(own){
    let k=q.deck.length-1;while(k>=0&&_rlTopKnown(q.deck[k],me.idx)){known.push(q.deck[k].id);k--}
    pool=_rlCount(q.deck.slice(0,k+1).map(c=>c.id));deckUnk=k+1;
    reshuffle=[...q.discard,...q.hand].map(c=>c.id);
    for(const D of G.districts)for(const c of D.cards)if(c.owner===q.idx)reshuffle.push(c.id);
  }else{
    x=rlPublicCards(q,me.idx);known=x.known;pool=x.U;deckUnk=x.deckUnk;hidden=x.handN;nonDeck=x.handN+x.clsN+x.facedown;
    reshuffle=[...x.discard,...x.play];
  }
  const out={x,own,pool,deckN:q.deck.length,known,deckUnk};
  if(!own){ // the hidden hand
    const sure=new Map();
    if(q.__sureR===G.round&&q.__sure&&hidden)for(const id in q.__sure){const n=Math.min(q.__sure[id],pool.get(id)||0);if(n>0)sure.set(id,n)}
    const U=_rlSum(pool);
    if(U===hidden)for(const [id,n] of pool)sure.set(id,n);
    let sn=_rlSum(sure);if(sn>hidden)sn=hidden;
    const acc=[0,0,0,0,0,0,0];_rlMeanAdd(acc,sure,sn);
    const rest=new Map(pool);for(const [id,n] of sure)_rlBump(rest,id,-n);
    _rlMeanAdd(acc,rest,hidden-sn);_rlMeanAdd(acc,_rlCount(x.handSeen),x.handSeen.length);
    const certain=[...x.handSeen];for(const [id,n] of sure)for(let i=0;i<n;i++)certain.push(id);
    out.hand={n:q.hand.length,exp:acc,certain,exact:certain.length===q.hand.length};
  }
  const acc=[0,0,0,0,0,0,0],top=known.slice(0,5),certain=[...top];
  _rlMeanAdd(acc,_rlCount(top),top.length);
  const r=Math.min(5-top.length,own?deckUnk:Math.max(0,deckUnk));
  if(r>0){_rlMeanAdd(acc,pool,r);
    const g=new Map();let gn=0;
    if(r>=deckUnk)for(const [id,n] of pool){const s=n-nonDeck;if(s>0){g.set(id,s);gn+=s}}
    if(gn<=r)for(const [id,n] of g)for(let i=0;i<n;i++)certain.push(id)}
  let m=5-top.length-Math.max(0,r),exact=certain.length===top.length+Math.max(0,r);
  if(m>0){
    const R=_rlCount(reshuffle);if(nonDeck){const acc2=[0,0,0,0,0,0,0];_rlMeanAdd(acc2,pool,nonDeck);
      const {s,n}=_rlStats(R),tot=n+nonDeck,k=Math.min(m,tot);for(let i=0;i<7;i++)acc[i]+=k*(s[i]+acc2[i])/tot;if(tot)exact=false}
    else{const n=_rlSum(R);_rlMeanAdd(acc,R,Math.min(m,n));if(n>m)exact=false;else if(exact)for(const [id,k] of R)for(let i=0;i<k;i++)certain.push(id)}
  }
  out.next={exp:acc,certain,exact};
  return out;
}

// ---- game end ----
function rlEndInfo(p,opp){
  const VW=rlVW(),r=G.round||1,H=G.__vpH&&(G.__vpH[Math.max(1,r-3)]||G.__vpH[1]),back=Math.max(1,r-Math.max(1,r-3));
  const rate=q=>Math.max(0,H&&r>1?(q.vp-H[q.idx])/back:q.vp/Math.max(1,r-1));
  const mr=rate(p),or_=opp?rate(opp):0,mg=Math.max(0,VW-p.vp),og=opp?Math.max(0,VW-opp.vp):VW;
  const left=Math.min(20,Math.ceil(Math.min(mg/Math.max(1,mr),og/Math.max(1,or_))));
  const near=Math.min(mg,og),last=(left<=1||near<=3)?1:0;
  return {VW,mr,or:or_,mg,og,left,last};
}
const _rlFacShares=m=>{const c={};let n=0;for(const [id,k] of m){n+=k;for(const f of (CARDS[id]&&CARDS[id].factions)||[])c[f]=(c[f]||0)+k}for(const f in c)c[f]/=Math.max(1,n);return c};
// per-decision cache (only trusted while _rlDSnap is set, like the synergy cache)
function _rlCtx(p){
  let x=_rlDSnap&&_rlDSnap.ctx;if(x&&x.p===p)return x;
  const opp=_rlLeadOpp(p);
  x={p,opp,_m:null,_o:null,_e:null,
    get my(){return this._m||(this._m=_rlFacShares(_rlCount(rlOwned(p).map(c=>c.id))))},
    get their(){return this._o||(this._o=opp?_rlFacShares(rlPublicCards(opp,p.idx).lib):{})},
    get end(){return this._e||(this._e=rlEndInfo(p,opp))}};
  if(_rlDSnap)_rlDSnap.ctx=x;return x;
}
const _rlShare=(sh,facs)=>{let s=0;for(const f of facs)s+=sh[f]||0;return s};

function rlStratState(s,p){
  const x=_rlCtx(p),opp=x.opp,e=x.end;
  const pad=n=>{for(let i=0;i<n;i++)s.push(0)};
  const PV=1+RL_PCOL.length+4+RL_PTRIG.length+RL_PRES.length+RL_PREC.length+RL_PMODS.length+1+6;
  for(let d=0;d<3;d++){
    const D=G.districts[d],P=D&&D.policy,pi=D?rlPolInfo(P):null;
    if(pi){for(let i=0;i<PV;i++)s.push(pi.vec[i]);const b=_rlPolBenefit(pi,d,p,opp);s.push(b[0],b[1],b[2],pi.care.length?_rlShare(x.my,pi.care):0,pi.care.length?_rlShare(x.their,pi.care):0)}
    else pad(PV+5);
    const id=pi?P.id:0;for(let i=0;i<RL_NPOL;i++)s.push(i===id?1:0);
  }
  const diff=p.vp-(opp?opp.vp:0),VW=e.VW;
  s.push(diff/VW,diff>0?1:0,diff<0?1:0,VW/20,e.mg/VW,e.og/VW,e.mr/3,e.or/3,e.left/10,e.last,e.mg<=3?1:0,e.og<=3?1:0);
  const nx=m=>{const a=m.next.exp;s.push(a[0]/10,a[1]/5,a[2]/10,a[3]/5,a[5]/3,a[6]/5,Math.min(1,m.next.certain.length/5),m.next.exact?1:0)};
  const poolF=m=>{const {s:t,n}=_rlStats(m),k=Math.max(1,n);s.push(t[0]/k/3,t[1]/k/2,t[2]/k/3,t[3]/k,t[4]/k/4,t[5]/k)};
  if(opp){
    const m=rlDeckModel(opp,p),c=m.x,lib=_rlSum(c.lib);
    s.push(c.gained/10,c.purged/5,lib/30,_rlSum(c.U)/20,c.discard.length/20,m.deckN<5?1:0,(m.deckN%5)/5,Math.min(5,m.known.length)/5);
    poolF(m.pool);
    const h=m.hand.exp;s.push(m.hand.n/10,h[0]/10,h[1]/5,h[2]/10,h[3]/5,h[5]/3,m.hand.exact?1:0);
    nx(m);
    const sh=x.their;for(const f of RL_FACS)s.push(sh[f]||0);
  }else pad(8+6+7+8+RL_FACS.length);
  {const m=rlDeckModel(p,p);s.push(m.deckN<5?1:0,(m.deckN%5)/5,Math.min(5,m.known.length)/5);poolF(m.pool);nx(m)}
  for(let k=0;k<2;k++){const c=p.classified[k];
    if(!c){pad(1+RL_CS.length+2);continue}
    const ci=rlCardInfo(c.id);s.push(1,...(ci?ci.cs:new Array(RL_CS.length).fill(0)),G.districts.some((_,i)=>canPlayHere(p,i))?1:0,rlClsHeld(c)/5)}
  let hi=0,lo=0;if(opp&&opp.classified.length){const h=opp.classified.map(rlClsHeld);hi=Math.max(...h);lo=Math.min(...h)}
  s.push(hi/5,lo/5);
}

// appended option features. strat: {hard, playCls, pass, discard} for the policy / Classified-response decisions.
function rlStratOpt(a,p,{id=null,c=null,d=null,pol=null,strat=null}){
  const b=a.length;for(let i=0;i<RL_AX;i++)a.push(0);
  const ci=id?rlCardInfo(id):null,hidden=c&&c.owner!==p.idx&&!c.faceUp;
  const D=d!=null&&d>=0?G.districts[d]:null,choosing=!!pol;
  if(!ci&&!D&&!strat)return;
  const x=_rlCtx(p),opp=x.opp;
  if(strat){a[b]=1;a[b+1]=strat.hard?1:0}
  const P=choosing?pol:D&&D.policy,pi=D?rlPolInfo(P):null;
  if(pi){
    for(let i=0;i<RL_PRES.length;i++)a[b+2+i]=pi.res[i];
    const bn=_rlPolBenefit(pi,d,p,opp);a[b+8]=bn[0];a[b+9]=bn[1];a[b+10]=bn[2];
    const facOk=f=>!f||!!(ci&&ci.facs.includes(f)),m=pi.mods,card=choosing||!!ci;
    a[b+11]=m.has('playLimit')?1:0;a[b+12]=card&&m.has('enterAtk')&&(choosing||(ci.unit&&facOk(pi.atkFac)))?1:0;
    a[b+13]=card&&m.has('enterGain')&&(choosing||facOk(pi.gainFac))?1:0;a[b+14]=card&&m.has('entrench')&&(choosing||facOk(pi.entFac))?1:0;
    a[b+15]=m.has('freeClassified')?1:0;a[b+16]=m.has('corpCap')?1:0;a[b+17]=m.has('extraAct')&&_rlPolReaches(pi,d,p)?1:0;
    a[b+18]=m.has('stripEntrench')||m.has('keepVotes')||m.has('noChoose')||m.has('controlByPop')||m.has('grantAct')||m.has('gainFaction')?1:0;
    if(pi.care.length){a[b+19]=_rlShare(x.my,pi.care);a[b+20]=_rlShare(x.their,pi.care)}
  }
  if(choosing&&D){
    const old=rlPolInfo(D.policy);if(old){const bn=_rlPolBenefit(old,d,p,opp);a[b+21]=bn[0];a[b+22]=bn[1];a[b+23]=bn[2];a[b+24]=1}
    a[b+25+Math.min(2,d)]=1;
    let op=0;for(const q of G.players)if(q!==p)op=Math.max(op,power(d,q.idx));
    const ctl=controller(d),mc=D.corps.filter(k=>k.owner===p.idx).length;
    a[b+29]=power(d,p.idx)/10;a[b+30]=op/10;a[b+31]=ctl===p.idx?1:0;a[b+32]=ctl!=null&&ctl!==p.idx?1:0;a[b+33]=mc/3;a[b+34]=(D.corps.length-mc)/3;
  }
  if(strat&&strat.discard)a[b+28]=1;
  if(choosing||(strat&&strat.discard)){const diff=p.vp-(opp?opp.vp:0);a[b+35]=diff/x.end.VW;a[b+36]=diff>0?1:0}
  if(ci&&!hidden){
    const care=choosing?[]:ci.care;
    if(care.length){a[b+37]=1;a[b+38]=_rlShare(x.my,care);a[b+39]=_rlShare(x.their,care)}
    if(ci.anti.length)a[b+40]=_rlShare(x.my,ci.anti)-_rlShare(x.their,ci.anti);
    a[b+47]=ci.oneShot;a[b+48]=ci.reactive;
    if(ci.reactive||ci.oneShot||ci.votes){const e=x.end;a[b+49]=ci.reactive*e.left/10;a[b+50]=ci.votes&&e.last?1:0}
  }
  if(strat&&(strat.playCls||strat.pass)){const e=x.end;a[b+41]=strat.playCls?1:0;a[b+42]=strat.pass?1:0;
    if(c){a[b+43]=rlClsHeld(c)/5;a[b+44]=1}a[b+45]=e.left/10;a[b+46]=e.last}
}

/* ---------- idea inputs: pending cards, hand, face-down, election, board, corps, shop, threats, tendencies, history ----------
   Public information plus the deciding player's own cards only. All functions are read-only. */
const _rlIdeaInfo=new WeakMap();
function rlIdeaCard(id){
  const d=CARDS[id];if(!d)return null;const key=d.rule||d;let x=_rlIdeaInfo.get(key);if(x)return x;
  const ci=rlCardInfo(id),tg=_rlCardTags(d)||{};
  // kill/purge effects aimed at others ("kill" is stored as toZone discard by engine.js normSteps) and Attack changes
  let kill=0,buff=0;const walk=v=>{if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object'){
    if(/^kill/.test(v.a||'')||(v.a==='toZone'&&(v.zone==='discard'||v.zone==='purge')&&v.tgt&&v.tgt!=='self'&&v.tgt.owner!=='me'))kill=1;
    if(v.a==='atk')buff=1;Object.values(v).forEach(walk)}};
  walk((d.rule&&d.rule.abilities)||[]);
  x={...ci,kill,move:tg.move?1:0,tags:RL_TAGH.map(t=>(t==='atkBuff'?buff:tg[t])?1:0),corpTag:tg.corp?1:0};
  _rlIdeaInfo.set(key,x);return x;
}
// P(at least one of K marked cards among n drawn from N)
function _rlHyper(N,K,n){if(n<=0||K<=0||N<=0)return 0;let none=1;for(let i=0;i<n&&none>0;i++)none*=Math.max(0,N-K-i)/Math.max(1,N-i);return 1-none}
function _rlElecOutcome(E,votes,ctl){ // votes: [me,opp]; ctl: per District. -> RL_EL values (raw) plus gains
  const P=G.players,cnt=P.map(q=>{let n=0;for(const c of ctl)if(c===q.idx)n++;return n});
  const over=q=>{if(!q)return 0;let o=0;for(const z of P)if(z!==q)o=Math.max(o,cnt[z.idx]);return cnt[q.idx]>=overthrowNeed(o)&&E.can[q.idx]?1:0};
  const me=E.me,opp=E.opp,mo=over(me),oo=over(opp);
  let pres=0;if(mo)pres=1;else if(oo)pres=-1;else{const m=votes[0]-votes[1]||me.pop-(opp?opp.pop:0);pres=m>0?1:m<0?-1:0}
  const loc=(q,v)=>q?Math.min(cnt[q.idx],Math.floor(v/(localCost()))):0;
  const ml=loc(me,votes[0]),ol=loc(opp,votes[1]),mg=(pres>0?2:0)+ml,og=(pres<0?2:0)+ol,VW=E.VW;
  return {cnt,pres,ml,ol,mo,oo,mg,og,iWin:me.vp+mg>=VW?1:0,oWin:opp&&opp.vp+og>=VW?1:0};
}
let _rlIdeaC=null;
function rlIdeaData(p){
  let tot=0;for(const D of G.districts)tot+=D.cards.length+(D.slot?D.slot.length:0)*101;
  const stamp=p.hand.length+100*tot+1e5*p.classified.length+1e6*p.money+1e9*(G.round||0)+1e11*G.shop.length;
  const C0=_rlIdeaC;if(C0&&_rlDSnap&&C0.snap===_rlDSnap&&C0.p===p&&C0.stamp===stamp)return C0;
  const x={snap:_rlDSnap,p,stamp},opp=_rlLeadOpp(p),nd=G.districts.length;x.opp=opp;
  const seen=(q,c)=>c.faceUp||(!!(c.rev||(typeof seesHidden==='function'&&seesHidden(p.idx)))&&canSee(c,p.idx));
  const pub=G.players.map(q=>q===p?null:rlPublicCards(q,p.idx));
  const mean=pub.map(u=>{if(!u)return null;let n=0,a=0,v=0,o=0;for(const [id,k] of u.U){const c=rlCardInfo(id);if(!c)continue;n+=k;a+=k*c.atk;v+=k*c.votes;o+=k*c.pop}return n?[a/n,v/n,o/n]:[0,0,0]});
  const snap=G.players.length===2&&!(typeof _ismInSearch!=='undefined'&&_ismInSearch)?_rlDSnap:null;
  const votes=new Map(),vOn=c=>{let v=votes.get(c);if(v===undefined){v=votesOn(c);votes.set(c,v)}return v};
  const popCtl=G.districts.map(D=>!!(D.policy&&D.policy.popControl));
  const elseAtk=[0,0,0],elseBy=G.districts.map(()=>G.players.map(()=>0));
  for(let d=0;d<3;d++){const D=G.districts[d];if(!D)continue;
    for(const c of D.cards){if(c.id!=='proxy-pylon'||c.silenced)continue;
      if(c.owner===p.idx&&!c.faceUp){const a=rlCardInfo(c.id)?.atk||0;for(let od=0;od<3;od++)if(od!==d&&!popCtl[od])elseAtk[od]+=a}
      else if(c.owner!==p.idx&&!c.faceUp&&seen(G.players[c.owner],c)){const a=rlCardInfo(c.id)?.atk||0;for(let od=0;od<3;od++)if(od!==d&&!popCtl[od])elseBy[od][c.owner]+=a}}}
  x.pend=[];x.fd=[];x.board=[];x.corp=[];x.pw=[];x.ctl=[];
  let pendPop=0;
  for(let d=0;d<3;d++){
    const D=G.districts[d],pc=popCtl[d],pe={n:0,atk:0,ctrl:elseAtk[d],votes:0,pop:0},fd={n:0,atk:0,votes:0,by:elseBy[d].slice()},bd=[[0,0,0,0,0,0],[0,0,0,0,0,0]];
    x.pend.push(pe);x.fd.push(fd);x.board.push(bd);
    if(!D){x.corp.push([0,0,0,0,0]);x.pw.push(G.players.map(()=>0));x.ctl.push(null);continue}
    for(const c of D.cards){
      const mine=c.owner===p.idx;
      if(mine&&!c.faceUp){const ci=rlCardInfo(c.id);if(ci){const ca=ci.atk+(ci.unit?(c.atkMod||0):0);pe.n++;pe.atk+=ca;pe.ctrl+=pc?ci.pop:(c.id==='proxy-pylon'?0:ca);pe.votes+=ci.votes;pe.pop+=ci.pop}}
      if(!mine&&!c.faceUp){fd.n++;if(seen(G.players[c.owner],c)){const ci=rlCardInfo(c.id);if(ci){fd.atk+=ci.atk;fd.votes+=ci.votes;fd.by[c.owner]+=pc?ci.pop:(c.id==='proxy-pylon'?0:ci.atk)}}else{const m=mean[c.owner];fd.atk+=m[0];fd.votes+=m[1];fd.by[c.owner]+=pc?m[2]:m[0]}}
      if(!mine&&!seen(G.players[c.owner],c))continue;
      const ci=rlIdeaCard(c.id);if(!ci)continue;const s=bd[mine?0:1],off=c.silenced;
      if(c.faceUp&&!off&&ci.act&&!c.activated)s[0]++;
      if(!off){s[1]+=ci.kill;s[2]+=ci.silence;s[3]+=ci.move}
      if(c.faceUp&&typeof staysEntrenched==='function'&&staysEntrenched(c))s[4]++;
      if(c.faceUp?vOn(c)>0:ci.votes>0)s[5]++;
    }
    pendPop+=pe.pop;
    let mc=0,oc=0,mr=0,or=0;for(const k of D.corps){if(k.owner===p.idx){mc++;if(!k.used)mr++}else{oc++;if(!k.used)or++}}
    x.corp.push([mc,oc,mr,or,Math.max(0,corpCap(d)-D.corps.length)]);
    x.pw.push(G.players.map(q=>snap?snap[d][q===p?0:1]:power(d,q.idx)));x.ctl.push(snap?snap[d][2]:controller(d));
  }
  x.pendPop=pendPop;
  // election projection (votes on cards + stored votes; "proj" also counts my pending cards and the expected face-down ones)
  const E={me:p,opp,VW:rlVW(),can:G.players.map(q=>canOverthrow(q)?1:0)};x.E=E;
  const stay=G.districts.map((_,d)=>votesStay(d));x.stay=stay;
  const onCards=q=>{let v=0;for(let d=0;d<nd;d++){if(stay[d])continue;for(const c of G.districts[d].cards)if(c.owner===q.idx&&c.faceUp)v+=vOn(c)}return v};
  const locked=(q,extra)=>!!(q.hit10||q.pop+extra<=-10);
  const votesOf=(q,extraPop,extra)=>q?(G.fist?G.fist[q.idx]||0:(locked(q,extraPop)?0:onCards(q)+extra)+(q.bank||0)):0;
  let myPend=0,opExp=0;for(let d=0;d<3;d++){if(stay[d])continue;myPend+=x.pend[d].votes;opExp+=x.fd[d].votes}
  x.vNow=[votesOf(p,0,0),votesOf(opp,0,0)];x.vProj=[votesOf(p,pendPop,myPend),votesOf(opp,0,opExp)];
  x.ctlProj=x.ctl.map((c,d)=>{const m=x.pw[d][p.idx]+x.pend[d].ctrl;let o=0,oi=null;for(const q of G.players)if(q!==p){const v=(x.pw[d][q.idx]||0)+x.fd[d].by[q.idx];if(v>o){o=v;oi=q.idx}}
    return m>o?p.idx:o>m?oi:c});
  x.now=_rlElecOutcome(E,x.vNow,x.ctl);x.proj=_rlElecOutcome(E,x.vProj,x.ctlProj);
  // hand
  const h=new Array(13).fill(0),hf=new Array(RL_FACS.length).fill(0),ht=new Array(RL_TAGH.length).fill(0);let hAtk=0,hVotes=0;
  for(const c of p.hand){const ci=rlIdeaCard(c.id);if(!ci)continue;
    h[0]+=ci.atk;h[1]+=ci.votes;h[2]+=ci.pop;h[3]+=ci.disrupt;h[4]+=ci.draw;h[5]+=ci.money;h[6]+=ci.unit;h[7]+=ci.act;h[8]+=ci.reactive;h[9]+=ci.silence;h[10]+=ci.ent;
    h[11]=Math.max(h[11],ci.atk);h[12]=Math.max(h[12],ci.votes);
    for(let i=0;i<RL_FACS.length;i++)if(ci.facs.includes(RL_FACS[i]))hf[i]++;
    for(let i=0;i<RL_TAGH.length;i++)ht[i]+=ci.tags[i]}
  x.hand=h;x.handFac=hf;x.handTag=ht;
  // shop
  const tiers=[[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0]];let mine=0,theirs=0,bAtk=0,bVotes=0;
  const om=opp?opp.money||0:0;
  for(const id of G.shop){const ci=id&&rlIdeaCard(id);if(!ci)continue;const cost=C(id).cost,t=tiers[cost<=1?0:cost===2?1:2];
    t[0]++;t[1]=Math.max(t[1],ci.atk);t[2]=Math.max(t[2],ci.votes);t[3]=Math.max(t[3],ci.draw);t[4]=Math.max(t[4],ci.disrupt);t[5]=Math.max(t[5],ci.corpTag);t[6]=Math.max(t[6],ci.act);
    if(cost<=p.money){mine++;bAtk=Math.max(bAtk,ci.atk);bVotes=Math.max(bVotes,ci.votes)}if(opp&&cost<=om)theirs++}
  x.tiers=tiers;x.shopMine=mine;x.shopTheirs=theirs;x.passAtk=bAtk;x.passVotes=bVotes;x.oppLib=opp?[...pub[opp.idx].lib.keys()]:[];
  // threats from the leading opponent's unseen cards: [hand, classified, face-down] x [reactive, silence, kill]
  const th=[[0,0,0],[0,0,0],[0,0,0]];
  if(opp){const u=pub[opp.idx];let N=0;const K=[0,0,0],sh=[0,0,0];
    for(const [id,k] of u.U){const ci=rlIdeaCard(id);N+=k;if(!ci)continue;K[0]+=k*ci.reactive;K[1]+=k*ci.silence;K[2]+=k*ci.kill}
    for(const id of u.handSeen){const ci=rlIdeaCard(id);if(ci){sh[0]|=ci.reactive;sh[1]|=ci.silence;sh[2]|=ci.kill}}
    [u.handN,u.clsN,u.facedown].forEach((n,z)=>{for(let j=0;j<3;j++)th[z][j]=z===0&&sh[j]?1:_rlHyper(N,K[j],n)});
  }
  x.threat=th;
  // opponent tendencies (ratios of G.oppPat: revealed cards and announced vote totals)
  const op=(opp&&G.oppPat&&G.oppPat[opp.idx])||null,rat=(a,b,z)=>b>0?a/b:z;
  x.tend=op?[rat(op.layD[0],op.layTot,0),rat(op.layD[1],op.layTot,0),rat(op.layD[2],op.layTot,0),rat(op.layAtk,op.layTot,0),Math.min(1,rat(op.votePres,op.voteFist,0)),
    rat(op.clsRevAtk,op.clsRev,0),rat(op.clsRevDisrupt,op.clsRev,0),rat(op.clsRevLate||0,op.clsRev,0),Math.min(1,op.layTot/30),Math.min(1,op.voteN/10),Math.min(1,op.clsRev/5)]:new Array(11).fill(0);
  x.presRatio=op&&op.voteFist>0?Math.min(1,op.votePres/op.voteFist):0.5;
  _rlIdeaC=x;return x;
}
function rlIdeaState(s,p){
  const x=rlIdeaData(p),opp=x.opp,oi=opp?opp.idx:-1,E=x.E,VW=E.VW;
  for(const e of x.pend)s.push(e.n/3,e.atk/5,e.votes/3,e.pop/5);
  s.push(x.pendPop/5,p.net+x.pendPop>=3?1:0,p.net+x.pendPop<=-3?1:0);
  const h=x.hand;s.push(h[0]/10,h[1]/5,h[2]/10,h[3]/3,h[4]/3,h[5]/3,h[6]/5,h[7]/3,h[8]/2,h[9]/2,h[10]/3,h[11]/5,h[12]/3);
  for(const v of x.handFac)s.push(v/5);for(const v of x.handTag)s.push(v/3);
  for(let d=0;d<3;d++){const f=x.fd[d];let o=0;for(const q of G.players)if(q!==p)o=Math.max(o,(x.pw[d][q.idx]||0)+f.by[q.idx]);
    s.push(f.n/3,f.atk/10,f.votes/5,f.n?((x.pw[d][p.idx]||0)+x.pend[d].atk-o)/5:0)}
  for(const [v,o] of [[x.vNow,x.now],[x.vProj,x.proj]])s.push(v[0]/10,v[1]/10,(v[0]-v[1])/5,o.pres>0?1:0,o.pres<0?1:0,o.ml/3,o.ol/3,o.mo,o.oo,o.iWin,o.oWin);
  const c=x.now.cnt,away=i=>{if(i<0)return 0;let o=0;for(const q of G.players)if(q.idx!==i)o=Math.max(o,c[q.idx]);return E.can[i]&&overthrowNeed(o)-c[i]===1?1:0};
  s.push(away(p.idx),away(oi),E.can[p.idx],oi>=0?E.can[oi]:0);
  for(const bd of x.board)for(const b of bd)for(const v of b)s.push(v/3);
  for(const k of x.corp)for(const v of k)s.push(v/3);
  for(const t of x.tiers)s.push(t[0]/3,t[1]/5,t[2]/3,t[3],t[4],t[5],t[6]);
  s.push(x.shopMine/5,x.shopTheirs/5);
  for(const z of x.threat)s.push(z[0],z[1],z[2]);
  s.push(...x.tend);
  // history: previous turn and this turn so far
  const H=G.__hist,r=G.round||1;
  const buysOf=rr=>{const a=[0,0,0,0,0,0],e=H&&H.ev[rr]&&oi>=0&&H.ev[rr][oi];if(e)for(const id of e.buys){const ci=rlCardInfo(id);if(!ci)continue;a[0]+=1/3;a[1]+=ci.atk/5;a[2]+=ci.votes/3;a[3]+=ci.cost/10;a[4]+=ci.disrupt/2;a[5]+=ci.reactive}return a};
  s.push(...buysOf(r-1),...buysOf(r));
  const ev=(rr,i)=>(H&&H.ev[rr]&&i>=0&&H.ev[rr][i])||{killed:0,silenced:0};
  s.push(ev(r-1,p.idx).killed/3,ev(r-1,p.idx).silenced/3,ev(r,p.idx).killed/3,ev(r,p.idx).silenced/3,ev(r-1,oi).killed/3,ev(r-1,oi).silenced/3);
  const a=H&&H.pat[r-1]&&H.pat[r-1][oi],b=H&&H.pat[r]&&H.pat[r][oi];
  if(a&&b){const fist=b.voteFist-a.voteFist,pres=b.votePres-a.votePres;s.push(fist>0?pres/fist:0,Math.max(0,fist-pres)/10,b.voteN>a.voteN?1:0,(b.layD[0]-a.layD[0])/3,(b.layD[1]-a.layD[1])/3,(b.layD[2]-a.layD[2])/3)}
  else s.push(0,0,0,0,0,0);
}
function _rlSynStats(id,cards,skip){let sum=0,hi=0,lo=0;if(_rlSyn)for(const o of cards){if(o===skip)continue;const v=_rlSyn.pairs[id<o.id?id+'|'+o.id:o.id+'|'+id];if(v){sum+=v;if(v>hi)hi=v;if(v<lo)lo=v}}return [Math.max(-3,Math.min(3,sum)),hi,lo]}
// appended option features (RL_IA_NAMES). type = decision type.
function rlIdeaOpt(a,type,p,{id=null,c=null,d=null,add=0,amt=null,none=0,cls=0,no=0,slot=null}={}){
  const b=a.length;for(let i=0;i<RL_IA;i++)a.push(0);
  if(type==='vote'){
    const x=rlIdeaData(p),opp=x.opp,f=(G.fist&&G.fist[p.idx])||amt||0,of=(G.fist&&opp&&G.fist[opp.idx])||0,v=amt||0;
    let ctl=0;for(const k of x.ctl)if(k===p.idx)ctl++;
    const vp=p.vp+(v>of?2:0)+Math.min(ctl,Math.floor((f-v)/localCost())),exp=x.presRatio*of;
    a[b+15]=vp>=x.E.VW?1:0;a[b+16]=vp/x.E.VW;a[b+53]=(v-exp)/10;a[b+54]=v>exp?1:0;return}
  if(type==='buy'){
    const x=rlIdeaData(p),opp=x.opp;
    if(none){a[b+32]=x.passAtk/5;a[b+33]=x.passVotes/3;return}
    const ci=id&&rlIdeaCard(id);if(!ci)return;const cost=C(id).cost,left=p.money-cost;
    a[b+28]=left/10;a[b+29]=opp&&(opp.money||0)>=cost?1:0;
    a[b+30]=Math.max(-1,Math.min(1,rlSynergySum(id,x.oppLib)/3));
    let more=0;for(const o of G.shop)if(o!==id&&C(o).cost<=left)more++;a[b+31]=more/5;
    if(slot){a[b+34]=1;a[b+35+Math.min(2,slot.d)]=1}
    return}
  const card=id&&!(c&&c.owner!==p.idx&&!c.faceUp)?rlIdeaCard(id):null,hasD=d!=null&&d>=0&&d<3&&!!G.districts[d];
  if(!card&&!hasD)return;
  const x=rlIdeaData(p),lay=type==='lay';
  if(hasD){
    const pe=x.pend[d],fd=x.fd[d];let op=0,opE=0;for(const q of G.players)if(q!==p){const v=x.pw[d][q.idx]||0;op=Math.max(op,v);opE=Math.max(opE,v+fd.by[q.idx])}
    const pc=!!(G.districts[d]&&G.districts[d].policy&&G.districts[d].policy.popControl);
    const atk=lay&&card?(pc?card.pop:(id==='proxy-pylon'?0:card.atk)):0,my=(x.pw[d][p.idx]||0)+pe.ctrl+atk,pop=p.net+x.pendPop+(lay&&card?card.pop:0);
    a[b]=pe.atk/5;a[b+1]=pe.votes/3;a[b+2]=pe.pop/5;a[b+3]=my/10;a[b+4]=(my-op)/5;a[b+5]=pop>=3?1:0;a[b+6]=pop<=-3?1:0;
    a[b+7]=fd.n/3;a[b+8]=fd.atk/10;a[b+9]=(my-opE)/5;
    const my_=x.board[d][0],ob=x.board[d][1];a[b+17]=my_[0]/3;a[b+18]=ob[0]/3;a[b+19]=(ob[1]+ob[2])/3;a[b+20]=ob[4]/3;
    const k=x.corp[d];a[b+24]=k[0]/3;a[b+25]=k[1]/3;a[b+26]=k[4]/3;a[b+27]=card&&card.corpTag&&k[4]>0?1:0;
    a[b+52]=x.tend[d];
    if(lay&&card){
      const votes=x.vProj.slice();if(!x.stay[d]&&!G.fist)votes[0]+=card.votes;
      const ctl=x.ctlProj.slice();if(my>opE)ctl[d]=p.idx;
      if(id==='proxy-pylon'){for(let od=0;od<3;od++)if(od!==d&&!G.districts[od]?.policy?.popControl){let oo=0;for(const q of G.players)if(q!==p)oo=Math.max(oo,(x.pw[od][q.idx]||0)+x.fd[od].by[q.idx]);if((x.pw[od][p.idx]||0)+x.pend[od].ctrl+card.atk>oo)ctl[od]=p.idx}}
      const o=_rlElecOutcome(x.E,votes,ctl);
      a[b+10]=(votes[0]-votes[1])/5;a[b+11]=o.pres>0?1:0;a[b+12]=ctl[d]===p.idx?1:0;a[b+13]=o.iWin;a[b+14]=o.mg/4}
  }
  if(card){
    a[b+21]=card.kill;a[b+22]=card.move;a[b+23]=card.silence;
    const hs=_rlSynStats(id,p.hand,c);a[b+38]=hs[0];a[b+39]=hs[1];a[b+40]=hs[2];
    if(hasD){const mine=G.districts[d].cards.filter(k=>k.owner===p.idx),ds=_rlSynStats(id,mine,c);a[b+41]=ds[0];a[b+42]=ds[1];a[b+43]=ds[2]}
    let mate=0,ra=0,rv=0;for(const h of p.hand){if(h===c)continue;const ci=rlCardInfo(h.id);if(!ci)continue;ra+=ci.atk;rv+=ci.votes;if(ci.facs.some(f=>card.facs.includes(f)))mate++}
    a[b+44]=mate/5;a[b+45]=ra/10;a[b+46]=rv/5;
    const t=x.threat,any=j=>1-(1-t[0][j])*(1-t[1][j])*(1-t[2][j]);
    if(type==='activate'&&!no){a[b+47]=any(1);a[b+48]=any(0);a[b+49]=any(2)}
    if(lay){a[b+50]=any(2)*(card.unit?1:0)*(cls?0:1);a[b+51]=any(1)*(cls?0:1)}
  }
}
// Buy-phase hook data: turn history and tendency snapshots (public events only; frozen inside search)
function _rlHistory(){
  if(!G||!G.players||(typeof _ismInSearch!=='undefined'&&_ismInSearch))return null;
  return G.__hist||(G.__hist={pat:{},ev:{}});
}
function _rlHistSeat(i){const H=_rlHistory();if(!H||!G.players[i])return null;const r=G.round||1;return (H.ev[r]||(H.ev[r]=G.players.map(()=>({buys:[],killed:0,silenced:0}))))[i]}
{
  if(typeof fireEvent==='function'){const _fe=fireEvent;fireEvent=function(name,ev,by){
    if((name==='bought'||name==='killed')&&ev){const card=ev.uid!=null?ev:ev.card,who=ev.uid!=null?by:ev.by;
      if(card){const s=_rlHistSeat(name==='bought'?(who??card.owner):card.owner);if(s){if(name==='bought')s.buys.push(card.id);else if(who!==card.owner)s.killed++}}}
    return _fe.apply(this,arguments)};}
  if(typeof election==='function'){const _el=election;election=function(){
    if(G&&G.districts)for(const D of G.districts)for(const c of D.cards)if(c.silenced){const s=_rlHistSeat(c.owner);if(s)s.silenced++}
    return _el.apply(this,arguments)};}
}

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
function _rlTgtEff(title,desc){
  const t=String(title||'');
  if(!desc||!desc.prim){if(/vote/i.test(t))return 'vote';if(/attack/i.test(t))return 'buff';return 'other'}
  const pr=desc.prim,v=desc.verb;
  if(pr==='moveZone'){if(v==='discard')return 'kill';if(v==='purge')return 'purge';if(v==='hand')return 'hand';if(v==='top'||v==='deck')return 'top';if(v==='classified')return 'classify';if(v==='district')return 'move';return 'other'}
  if(pr==='moveUnitOrCorp')return 'move';if(pr==='setStatus')return desc.status==='activated'?'buff':(desc.status==='entrenched'?'debuff':'silence');if(pr==='swap')return 'swap';if(pr==='control')return 'debuff';
  if(pr==='target'&&desc.srcId==='hyperstition')return 'play';
  if(pr==='modify')return desc.harm?'debuff':(/vote/i.test(desc.what||'')?'vote':'buff');
  if(pr==='play')return 'play';return 'other';
}
const _RL_TE_BAD=new Set(['kill','silence','debuff','hand','top']); // hand/top added Dec 25 (UFO, Battle Droid aimed at own cards); // effects that only hurt the target's owner (classify/purge/move/top of your own card can be a good play)
// appended target-effect features (RL_TA_NAMES); teff={title,desc} only for 'target' decisions, zeros otherwise. Hidden enemy cards show only owner/zone bits.
function rlTgtOpt(a,p,teff,c){
  const b=a.length;for(let i=0;i<RL_TA;i++)a.push(0);if(!teff)return;
  const e=_rlTgtEff(teff.title,teff.desc),E=RL_TE_EFF.length;a[b+RL_TE_EFF.indexOf(e)]=1;a[b+E]=teff.desc&&teff.desc.harm?1:0;
  if(!c)return;
  const mine=c.owner===p.idx,bad=_RL_TE_BAD.has(e),ip=typeof inPlay==='function'&&inPlay(c);
  const vis=mine||c.faceUp||(typeof canSee==='function'&&canSee(c,p.idx));
  const debater=!!(vis&&(c.id==='master-debater'||c.id==='ghostly-grifter'));
  const byOwnerTrig=!!(teff.desc&&(teff.desc.prim==='trigAct'||teff.desc.prim==='trigPE')&&teff.desc.byOwner);
  const topGift=!mine&&e==='top'&&!ip&&vis&&((rlCardInfo(c.id)?.votes||0)>0||(rlCardInfo(c.id)?.atk||0)>=3||(rlCardInfo(c.id)?.cost||0)>=2);
  const oppRes=!mine&&isUnit(c)&&(e==='kill'||e==='purge')&&typeof allInPlay==='function'&&allInPlay().some(r=>r.owner!==p.idx&&r.id==='resentment'&&r.faceUp&&!r.silenced);
  const mineBad=oppRes?(allInPlay().some(r=>r.owner===p.idx&&isUnit(r))):((byOwnerTrig||(debater&&(e==='kill'||e==='purge')))?false:(mine&&bad));
  const oppBad=(byOwnerTrig||topGift||oppRes||(debater&&(e==='kill'||e==='purge')))?false:(!mine&&(bad||e==='purge'));
  a[b+E+1]=mine?1:0;a[b+E+2]=mineBad?1:0;a[b+E+3]=oppBad?1:0;a[b+E+4]=ip?1:0;
  if(!vis)return;
  const dc=def(c)||{};a[b+E+5]=(typeof atkOf==='function'?atkOf(c):0)/5;a[b+E+6]=(typeof votesOn==='function'&&ip?votesOn(c):(dc.votes||0))/3;
  a[b+E+7]=dc.entrenched||(dc.rule&&dc.rule.entX)?1:0;a[b+E+9]=dc.starter?1:0;
  if(ip&&typeof controller==='function'){const d=districtOf(c);if(d!=null&&controller(d)===c.owner){const my=power(d,c.owner)-atkOf(c);let op=0;for(const q of G.players)if(q.idx!==c.owner)op=Math.max(op,power(d,q.idx));if(my<=op)a[b+E+8]=1}}
}
// appended generic-choice features (RL_CA_NAMES); cho={kind,hard,n,idx,val,label} only for rlPickChoice, zeros otherwise.
const _RL_CA_LB=[/kill|purge|destroy/i,/move/i,/classif/i,/money|\$|gain \d|resource/i,/draw/i,/vote/i,/attack|atk/i,/corporation|corp/i,/buy/i,/silenc/i,/popularity|pop\b/i];
function rlChoOpt(a,p,cho){
  const b=a.length;for(let i=0;i<RL_CA;i++)a.push(0);if(!cho)return;
  const K=RL_CA_KINDS.length,v=cho.val;let ki=RL_CA_KINDS.indexOf(cho.kind);if(ki<0)ki=K-1;a[b+ki]=1;
  a[b+K]=cho.hard?1:0;a[b+K+1]=Math.min(1,cho.n/5);a[b+K+2]=Math.min(1,cho.idx/5);
  let id=null,c=null;
  if(v&&v.uid!=null){c=v;if(c.owner===p.idx||c.faceUp)id=c.id}
  else if(cho.card&&cho.card.id){id=cho.card.id}
  else if(typeof v==='number'&&(cho.kind==='refresh'||cho.kind==='shopPlay')&&G.shop[v])id=G.shop[v];
  const o=b+K+3;
  if(id){const ci=rlCardInfo(id);if(ci){a[o]=ci.unit;a[o+1]=ci.atk/5;a[o+2]=ci.cost/6;a[o+3]=ci.pop/5;a[o+4]=ci.votes/3;a[o+5]=ci.act;a[o+6]=ci.disrupt;a[o+7]=ci.draw;a[o+8]=ci.money;a[o+9]=ci.ent;a[o+10]=CARDS[id]&&CARDS[id].starter?1:0}}
  if(c)a[o+11]=c.owner===p.idx?1:0;
  const lb=String(cho.label||'').replace(/<[^>]*>/g,' ');for(let i=0;i<_RL_CA_LB.length;i++)if(_RL_CA_LB[i].test(lb))a[o+12+i]=1;
  if(cho.corpRes){const cr=cho.corpRes;if(cr==='money')a[o+12+3]=1;if(cr==='vote'||cr==='votes')a[o+12+5]=1;if(cr==='atk')a[o+12+6]=1;if(cr==='pop')a[o+12+10]=1}
  const q=o+12+_RL_CA_LB.length;
  if(v&&v.idx!=null&&v.hand){let mx=-1e9;for(const x of G.players)mx=Math.max(mx,x.vp||0);a[q]=v===p?1:0;a[q+1]=((v.vp||0)-(p.vp||0))/12;a[q+2]=(v.vp||0)>=mx?1:0}
  if(v&&v.loc!=null)a[q+3]=1;if(c&&(def(c)||{}).entrenched)a[q+4]=1;
  if(v===true)a[q+5]=1;if(v==null)a[q+6]=1;
}
function rlBlindState(s,p){
  const opp=_rlLeadOpp(p);
  for(let d=0;d<3;d++){const D=G.districts[d];if(!D){s.push(0,0,0,0,0);continue}
    let u3=0;const pops=G.players.map(()=>0);
    for(const c of D.cards){if(!c.faceUp)continue;if(isUnit(c))u3++;pops[c.owner]+=(def(c).pop||0)}
    let mxO=-1e9,hasO=false;for(const q of G.players)if(q!==p){hasO=true;if(pops[q.idx]>mxO)mxO=pops[q.idx]}
    s.push(Math.min(1,u3/3),u3>=3?1:0,(pops[p.idx]-(hasO?mxO:0))/10,(typeof votesStay==='function'&&votesStay(d))?1:0,(D.slot?D.slot.length:0)/2);
  }
  const pv=q=>(q&&q.purged?q.purged.filter(c=>{const ci=rlCardInfo(c.id);return ci&&ci.votes>0}).length:0)/5;
  const du=q=>(q&&q.discard?q.discard.filter(c=>isUnit(c)).length:0)/5;
  const st=G.stack&&G.stack.length?G.stack[G.stack.length-1]:null;
  const src=st&&st.src!=null&&typeof findCard==='function'?findCard(st.src):null;
  const hitMe=(src&&src.owner!==p.idx&&Array.isArray(st.tg)&&st.tg.some(u=>{const tc=typeof u==='number'?findCard(u):null;return (tc&&tc.owner===p.idx)||u==='p'+p.idx}))?1:0;
  const hasDS=typeof allInPlay==='function'&&allInPlay().some(c=>c.owner===p.idx&&!c.silenced&&(def(c).rule.abilities||[]).some(a=>a.on==='replace'&&a.event==='moved'))?1:0;
  const topD=p.deck&&p.deck.length?p.deck[p.deck.length-1]:null;
  const topKn=topD&&(topD.__publicTop!=null||(topD.__knownTopBy==null?topD.__knownTop!=null:topD.__knownTopBy===p.idx)||(typeof seesHidden==='function'&&seesHidden(p.idx)));
  s.push((p.purged||[]).length/10,opp?(opp.purged||[]).length/10:0,pv(p),pv(opp),(p.discard||[]).length/15,du(p),du(opp),src?1:0,hitMe,G.noTgtUnits?1:0,p.corpChoice?1:0,hasDS,topKn?((rlCardInfo(topD.id)?.votes||0)/3):0);
}
function rlBlindOpt(a,type,p,{id=null,c=null,d=null,teff=null,cho=null}={}){
  const b=a.length;for(let i=0;i<RL_BA;i++)a.push(0);
  const vis=!c||c.owner===p.idx||c.faceUp||(typeof canSee==='function'&&canSee(c,p.idx));
  const vid=vis?id:null;
  if(vid&&d!=null&&d>=0&&d<3&&G.districts[d]){const fs=(CARDS[vid]&&CARDS[vid].factions)||[];
    if(G.districts[d].cards.some(k=>k!==c&&k.owner===p.idx&&k.faceUp&&(typeof factionsOf==='function'?factionsOf(k):(CARDS[k.id]?.factions||[])).some(f=>fs.includes(f))))a[b]=1;
    if(type==='lay'||type==='district'){const u3=G.districts[d].cards.filter(k=>k.faceUp&&isUnit(k)).length+(CARDS[vid]&&CARDS[vid].atk!=null?1:0);if(u3>=3)a[b+1]=1}}
  else if(d!=null&&d>=0&&d<3&&G.districts[d]&&type==='district'){if(G.districts[d].cards.filter(k=>k.faceUp&&isUnit(k)).length>=3)a[b+1]=1}
  if(c&&c.uid!=null&&G.stack&&G.stack.some(e=>e.src===c.uid))a[b+2]=1;
  if(vis&&c&&p.classified.includes(c)&&c.played)a[b+3]=Math.min(1,Math.max(0,(G.round||0)-c.played)/4);
  if(vis&&c&&isUnit(c))a[b+4]=(atkOf(c)-rlNum(CARDS[c.id].atk))/5;
  if(vis&&c)a[b+5]=(votesOn(c)-((CARDS[c.id].rule&&CARDS[c.id].rule.votes)||0))/3;
  if(vis&&vid&&(vid==='master-debater'||vid==='ghostly-grifter'))a[b+6]=1;
  if(teff){const e=_rlTgtEff(teff.title,teff.desc);if(e==='kill'||e==='purge')a[b+7]=1;
    if(teff.desc&&teff.desc.prim==='control')a[b+8]=1;
    if(teff.desc&&(teff.desc.toCtl==='activator'||teff.desc.prim==='control'||teff.desc.srcId==='hyperstition'))a[b+9]=1}
  if(cho){
    if(cho.kind==='wager'){a[b+10]=1;a[b+11]=cho.bidFrac||0;a[b+12]=cho.hits10?1:0;a[b+13]=cho.beatsOpp?1:0;
      if(cho.card&&cho.card.id){const ci=rlCardInfo(cho.card.id);a[b+14]=Math.max(-1,Math.min(2,(typeof cardValue==='function'?cardValue(cho.card.id,p):0)/5));if(ci){a[b+15]=ci.votes/3;a[b+16]=ci.atk/5}}}
    if(cho.corpRes==='money')a[b+17]=1;if(cho.corpRes==='pop')a[b+18]=1;if(cho.corpRes==='atk')a[b+19]=1;if(cho.corpRes==='vote'||cho.corpRes==='votes')a[b+20]=1;
    if(cho.kind==='faction'){a[b+21]=1;if(typeof cho.val==='string'){const ow=rlOwned(p);const m=ow.filter(k=>(CARDS[k.id]?.factions||[]).includes(cho.val)).length;a[b+22]=ow.length?m/ow.length:0}}
    if(cho.kind==='corp'||cho.kind==='multiMove'||cho.kind==='ucMove')a[b+23]=1;
    if(cho.kind==='deepState'){a[b+24]=1;
      const tz=cho.val;
      if(tz==='hand')a[b+29]=1;else if(tz==='discard')a[b+30]=1;else if(tz==='purge')a[b+31]=1;else if(tz==='top'||tz==='deck')a[b+32]=1;else if(tz==='classified')a[b+33]=1}
    if(cho.kind==='cardName')a[b+25]=1;
  }
  // cf7: pop threshold flags on lay/activate (matches core.js addPop -10 lock and +-3 turn thresholds)
  if(vid&&(type==='lay'||type==='activate')&&!cho){
    const dCard=CARDS[vid];
    if(dCard){
      let dp=0;
      if(type==='lay'&&typeof dCard.pop==='number')dp=dCard.pop;
      if(dCard.rule&&Array.isArray(dCard.rule.abilities)){
        const wantOn=type==='lay'?'enter':'activate';
        for(const ab of dCard.rule.abilities){
          if(!ab||ab.on!==wantOn)continue;
          if(ab.pay&&typeof ab.pay.pop==='number')dp-=ab.pay.pop;
          if(Array.isArray(ab.do)){for(const st of ab.do){if(st&&st.a==='pop'&&(st.who==null||st.who==='me')&&typeof st.n==='number')dp+=st.n}}
        }
      }
      if(dp!==0){
        const curPop=p.pop||0,newPop=Math.max(-10,Math.min(10,curPop+dp));
        const curNet=(p.net!=null?p.net:(curPop-(p.popStart??curPop))),newNet=curNet+dp;
        if(newPop<=-10||p.hit10)a[b+26]=1;
        if(dp<0&&!p.downHit&&curNet>-3&&newNet<=-3)a[b+27]=1;
        if(dp>0&&!p.upHit&&curNet<3&&newNet>=3)a[b+28]=1;
      }
    }
  }
  // cf7: top G.stack effect/card features (visible stack source & effect type for clsReveal / choices)
  if(G.stack&&G.stack.length){
    const st=G.stack[G.stack.length-1];
    const src=st&&st.src!=null&&typeof findCard==='function'?findCard(st.src):null;
    const srcVis=src&&(src.owner===p.idx||src.faceUp||(typeof canSee==='function'&&canSee(src,p.idx)));
    if(srcVis&&CARDS[src.id]){
      const abTxt=String(CARDS[src.id].auto||'')+' '+JSON.stringify((CARDS[src.id].rule&&CARDS[src.id].rule.abilities)||[]);
      if(/kill|purge|destroy/i.test(abTxt))a[b+34]=1;
      if(/silenc/i.test(abTxt))a[b+35]=1;
      if(/discard/i.test(abTxt))a[b+36]=1;
      if(/control|steal/i.test(abTxt))a[b+37]=1;
      if(/move|toZone|massZone/i.test(abTxt))a[b+38]=1;
      if(/removeVote|vote/i.test(abTxt))a[b+39]=1;
      if(/"a":"pop"|popularity/i.test(abTxt))a[b+40]=1;
      a[b+41]=Math.max(-1,Math.min(2,(typeof cardValue==='function'?cardValue(src.id,p):0)/5));
    }
    if(src&&src.owner!==p.idx&&Array.isArray(st.tg)&&typeof findCard==='function'){
      for(const u of st.tg){const tc=typeof u==='number'?findCard(u):null;if(tc&&tc.owner===p.idx&&tc.faceUp){
        const atk=typeof atkOf==='function'&&isUnit(tc)?atkOf(tc):0,vt=typeof votesOn==='function'?votesOn(tc):0;
        if(atk>=2||vt>=1){a[b+42]=1;break}}}}
  }
}
function rlOpt(type,p,{id=null,c=null,d=null,add=0,none=0,cls=0,yes=0,no=0,harm=0,optional=0,amt=null,voteF=null,pol=null,strat=null,slot=null,teff=null,cho=null}={}){
  if(strat){ // policy / Classified-response decisions: identical old columns (only the type), so an untrained net follows the Hard AI's pick
    const a=new Array(RL_A0).fill(0);a[39+RL_TYPES.indexOf(type)]=1;rlStratOpt(a,p,{id,c,d,pol,strat});rlIdeaOpt(a,type,p,{id,c,d});rlTgtOpt(a,p,null,null);rlChoOpt(a,p,null);rlBlindOpt(a,type,p,{});return {id,a,d,c,amt}}
  const a=[];rlCardF(a,id,c,p);rlDistF(a,d,p,add);a.push(none,cls,yes,no,harm,optional);
  for(let i=0;i<RL_TYPES.length;i++)a.push(RL_TYPES[i]===type?1:0);
  if(voteF){for(let i=0;i<5;i++)a.push(voteF[i]||0)}else{for(let i=0;i<5;i++)a.push(0)}
  rlSynF(a,id,c,p);
  rlStratOpt(a,p,{id,c,d});
  rlIdeaOpt(a,type,p,{id,c,d,add,amt,none,cls,no,slot});
  rlTgtOpt(a,p,teff,none?null:c);
  rlChoOpt(a,p,cho);
  rlBlindOpt(a,type,p,{id,c:none?null:c,d,teff,cho});
  return slot?{id,a,d,c,amt,slot}:{id,a,d,c,amt};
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
const RL_CF_VERSION=2;
const RL_CF_VERBS=['chooseOne','move','moveCorp','money','moveUnitOrCorp','toZone','atk','discardHand','corp','playAI','target','trigPE','trigAct','draw','control','entrench','deckToDiscard','purgeTop','killEach','removeVote','classifyTop','killAll','search','shuffleIn','votes','multiMove','silence','skipDiscard','play','byDistrict','destroyCorp','shopPile','againByPurge','manipulate','pop','buy','auction','refresh','forEachDistrict','killStrongest','cant','massZone','vp','choose','revealTop','untap','playShopTop','gainFaction','corpChoice','noTargetUnits','stealCorp','giveControl'];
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

// Card-feature v1 nets (201 inputs: OBAMA, ABE LINCOLN, cf6) have no 'giveControl' verb column; it counted as 'other' for them.
// Give the new column the weights of 'other', so those nets see every card exactly as before.
function _rlCardEncUp(ce){
  if(!ce||ce.version!==1||ce.cf!==RL_CF-1)return ce;
  const at=25+RL_CF_VERBS.indexOf('giveControl'),hid=ce.ba.length,Wa=[];
  for(let j=0;j<hid;j++){const r=ce.Wa.slice(j*ce.cf,(j+1)*ce.cf);r.splice(at,0,r[at]);for(const x of r)Wa.push(x)}
  return {...ce,version:RL_CF_VERSION,cf:RL_CF,Wa};
}
/* ---------- the network ---------- */
function rlLoad(w){
  if(!w||!w.dims)return null;const {E,H,H2}=w.dims;const oldS=w.dims.S,oldA=w.dims.A;
  if((oldS!==RL_SD&&oldS!==RL_S_CF5&&oldS!==RL_SS&&oldS!==RL_S0&&oldS!==48)||(oldA!==RL_AD&&oldA!==RL_A_CF6&&oldA!==RL_A_CF5B&&oldA!==RL_AT&&oldA!==RL_AI&&oldA!==RL_AS&&oldA!==RL_A0&&oldA!==49&&oldA!==43))return null;
  if(w.board)return _rlLoadBoard(w);
  const S=RL_SD,A=RL_AD,IN=S+A+E;const n={...w.dims,S,A,slotBuys:oldS===RL_SD||oldS===RL_S_CF5,cards:w.cards,ix:new Map(w.cards.map((id,i)=>[id,i+1]))};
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
    const ce=_rlCardEncUp(w.cardEnc);if(ce.cf!==RL_CF||ce.version!==RL_CF_VERSION)return null;
    n.cardEnc={Wa:Float32Array.from(ce.Wa),ba:Float32Array.from(ce.ba),Wb:Float32Array.from(ce.Wb),bb:Float32Array.from(ce.bb),hid:ce.ba.length,nullEmb:Float32Array.from(ce.nullEmb||new Array(E).fill(0))};
    _rlLoadStrat(n,w);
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
// optional strat extras of a card-feature net: per-card-ID embedding added to the encoder output (unknown ids = row 0 = zero)
// and the input weights of the card of a policy / Classified-response option (W, H x E)
function _rlLoadStrat(n,w){
  const ie=w.idEmb;n.idEmb=null;n.strat=null;n.stratW=null;
  if(ie&&ie.dim)n.idEmb={dim:ie.dim,ids:ie.ids,row:new Map(ie.ids.map((id,i)=>[id,i+1])),W:Float32Array.from(ie.W),P:Float32Array.from(ie.P)};
  if(w.strat){n.strat={prior:w.strat.prior};n.stratW=Float32Array.from(w.strat.W)}
  const fullTgt=RL_TA+RL_CA+RL_BA;
  n.tgtLin=null;if(w.tgtLin&&(w.tgtLin.length===RL_TA||w.tgtLin.length===RL_TA+RL_CA||w.tgtLin.length===RL_TA+RL_CA+26||w.tgtLin.length===fullTgt)){n.tgtLin=new Float32Array(fullTgt);n.tgtLin.set(w.tgtLin)}
  n.choice=!!(w.tgtLin&&w.tgtLin.length>=RL_TA+RL_CA);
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
  const sw=n.stratW,ie=n.idEmb;n.ep2=sw?new Float32Array(nc*H):null;
  const stratRow=(k,v)=>{for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=sw[h*E+e]*v[e];n.ep2[k*H+h]=t}};
  if(sw)stratRow(0,ce.nullEmb);
  for(let k=1;k<nc;k++){const cf=rlCardFeat(ids[k-1]);
    for(let j=0;j<hid;j++){let t=ce.ba[j];const o=j*RL_CF;for(let i=0;i<RL_CF;i++)t+=ce.Wa[o+i]*cf[i];hv[j]=t>0?t:0}
    for(let e=0;e<E;e++){let t=ce.bb[e];const o=e*hid;for(let j=0;j<hid;j++)t+=ce.Wb[o+j]*hv[j];ev[e]=t}
    const row=ie?ie.row.get(ids[k-1])||0:0;
    if(row)for(let e=0;e<E;e++){let t=0;for(let j=0;j<ie.dim;j++)t+=ie.P[e*ie.dim+j]*ie.W[row*ie.dim+j];ev[e]+=t}
    for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*ev[e];n.ep[k*H+h]=t}
    if(sw)stratRow(k,ev);
    if(n.board)_rlBoardCard(n,k,ev);}
  if(n.board)_rlBoardCard(n,0,ce.nullEmb);
  return n;
}
function rlValue(net,s){
  if(!net||!net.V1)return 0;
  if(net.board)return _rlValueB(net,s);
  const {S,VH,V1,vb1,v2,vb2}=net,nz=_rlNzList(s,S);let out=vb2;
  for(let h=0;h<VH;h++){let t=vb1[h];const o=h*S;for(let c=0;c<nz.n;c++){const i=nz.ix[c];t+=V1[o+i]*s[i]}if(t>0)out+=v2[h]*t}
  return out;
}
const rlWP=(net,s)=>Math.max(0,Math.min(1,0.5*(1+Math.max(-1,Math.min(1,rlValue(net,s))))));
let _rlBase=null,_rlH1=null,_rlProjS=null;
const _rlNzBuf={n:0,ix:new Int32Array(1024)}; // indices of the non-zero state features (most of the strategic block is zero)
function _rlNzList(s,S){let n=0;const ix=_rlNzBuf.ix;for(let i=0;i<S;i++)if(s[i])ix[n++]=i;_rlNzBuf.n=n;return _rlNzBuf}
/* ---------- cf2 ("board") nets: set encoder over s.board, option->board cross-attention, column-wise sparse trunk ---------- */
function _rlLoadBoard(w){
  const {S,A,E,H,H2,VH}=w.dims,b=w.board,D=b.D;
  if((S!==RL_SD&&S!==RL_S_CF5&&S!==RL_SS&&S!==RL_S0)||(A!==RL_AD&&A!==RL_A_CF6&&A!==RL_A_CF5B&&A!==RL_AT&&A!==RL_AI&&A!==RL_AS&&A!==RL_A0)||!w.cardEnc||b.version!==RL_BT_VERSION||b.TF!==RL_BTF)return null;
  const ce=_rlCardEncUp(w.cardEnc);if(ce.cf!==RL_CF||ce.version!==RL_CF_VERSION)return null;
  const F=a=>Float32Array.from(a),IN=RL_SD+RL_AD+E+3*D;
  // zero-pad old widths: state and option columns are appended inside their own blocks
  const pad=(src,rows,parts)=>{const o=[];const oc=parts.reduce((t,x)=>t+x[0],0),nc=parts.reduce((t,x)=>t+x[1],0);if(oc===nc)return F(src);const out=new Float32Array(rows*nc);
    for(let r=0;r<rows;r++){let i=r*oc,j=r*nc;for(const [a0,a1] of parts){for(let k=0;k<a0;k++)out[j+k]=src[i+k];i+=a0;j+=a1}}return out};
  const n={...w.dims,S:RL_SD,A:RL_AD,slotBuys:S===RL_SD||S===RL_S_CF5,arch:w.arch,cards:w.cards,ix:null,IN};
  n.W1=pad(w.W1,H,[[S,RL_SD],[A,RL_AD],[E+3*D,E+3*D]]);n.b1=F(w.b1);n.b2=F(w.b2);n.w3=F(w.w3);n.b3=w.b3[0];
  // transposed copies: inputs that are zero are skipped, one column per non-zero input
  const tr=(src,rows,cols)=>{const o=new Float32Array(rows*cols);for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)o[c*rows+r]=src[r*cols+c];return o};
  n.W1T=tr(n.W1,H,IN);n.W2T=tr(F(w.W2),H2,H);
  n.V1=pad(w.V1,VH,[[S,RL_SD],[2*D,2*D]]);n.V1T=tr(n.V1,VH,RL_SD+2*D);n.vb1=F(w.vb1);n.v2=F(w.v2);n.vb2=w.vb2[0];
  n.board={D,nh:b.heads,FF:b.FF,maxT:b.maxT};
  for(const k of ['Wt','bt','Wq','Wk','Wv','Wo','F1','f1','F2','f2','Cq','cq','Ck','Cv'])n.board[k]=F(b[k]);
  n.board.Cq=pad(b.Cq,D,[[A,RL_AD],[E,E]]);
  // appended input columns whose weights are all still zero are left out of the column-wise sums, so an upgraded net adds
  // the same terms in the same order as before (bit-identical logits and tie-breaks)
  const dead=(M,rows,nc,ranges)=>{const x=new Uint8Array(nc);for(const [lo,hi] of ranges)for(let c=lo;c<hi;c++){let z=1;for(let r=0;r<rows&&z;r++)if(M[r*nc+c])z=0;x[c]=z}return x};
  n.dead1=dead(n.W1,H,IN,[[RL_S0,RL_SD],[RL_SD+RL_A0,RL_SD+RL_AD]]);n.deadV=dead(n.V1,VH,RL_SD+2*D,[[RL_S0,RL_SD]]);
  _rlLoadStrat(n,w);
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
function _rlLive(cnt,dead){let m=0;for(let c=0;c<cnt;c++){const i=_rlIx[c];if(!dead[i]){_rlIx[m]=i;_rlXv[m]=_rlXv[c];m++}}return m}
function _rlValueB(net,s){
  const {S,VH,V1T,vb1,v2,vb2}=net,en=_rlEncodeBoard(net,s),acc=Float64Array.from(vb1),p=en.pooled;
  _rlCols(acc,V1T,VH,_rlIx,_rlXv,_rlLive(_rlNz(p,p.length,S,_rlNz(s,S,0,0)),net.deadV));
  let out=vb2;for(let h=0;h<VH;h++){const t=acc[h];if(t>0)out+=v2[h]*t}
  return out;
}
function _rlLogitsB(net,s,opts){
  const {S,A,E,H,H2,W1T,W2T,b1,b2,w3,b3,ep,ix,bpq}=net,b=net.board,D=b.D,nh=b.nh,Cq=b.Cq,qin=A+E;
  const en=_rlEncodeBoard(net,s),T=en.T,po=S+A+E,co=po+2*D;
  const base=Float64Array.from(b1),acc=new Float64Array(H),t2=new Float64Array(H2),q=new Float64Array(D),cr=new Float64Array(D);
  _rlCols(base,W1T,H,_rlIx,_rlXv,_rlLive(_rlNz(en.pooled,2*D,po,_rlNz(s,S,0,0)),net.dead1));
  const out=new Array(opts.length);
  for(let idx=0;idx<opts.length;idx++){const op=opts[idx],a=op.a,k=op.id?(ix.get(op.id)||0):0,ek=k*H;
    const sr=net.ep2&&a[RL_STRAT_COL]===1,tab=sr?net.ep2:ep;
    for(let h=0;h<H;h++)acc[h]=base[h]+tab[ek+h];
    let cnt=_rlNz(a,A,S,0);
    if(T&&!sr){
      for(let d=0;d<D;d++)q[d]=bpq[k*D+d];
      for(let c=0;c<cnt;c++){const i=_rlIx[c]-S,av=_rlXv[c];for(let d=0;d<D;d++)q[d]+=Cq[d*qin+i]*av}
      _rlAtt(q,0,en.K,en.V,T,D,nh,cr,0);cnt=_rlNz(cr,D,co,cnt);
    }
    _rlCols(acc,W1T,H,_rlIx,_rlXv,_rlLive(cnt,net.dead1));
    for(let j=0;j<H2;j++)t2[j]=b2[j];
    _rlCols(t2,W2T,H2,_rlIx,_rlXv,_rlPos(acc,H));
    let z=b3;for(let j=0;j<H2;j++){const t=t2[j];if(t>0)z+=w3[j]*t}
    if(net.strat&&a[RL_HARD_COL])z+=net.strat.prior*a[RL_HARD_COL];
    if(net.tgtLin){const tl=net.tgtLin,nl=tl.length;for(let i=0;i<nl;i++){const av=a[RL_AI+i];if(av)z+=tl[i]*av}}
    out[idx]=z}
  return out;
}
function rlLogits(net,s,opts){
  if(net.board)return _rlLogitsB(net,s,opts);
  const {S,A,H,H2,IN,W1,b1,W2,b2,w3,b3,ep,ix}=net;
  if(!_rlBase||_rlBase.length!==H){_rlBase=new Float32Array(H);_rlH1=new Float32Array(H)}
  const base=_rlBase,h1=_rlH1,nz=_rlNzList(s,S);
  for(let h=0;h<H;h++){let t=b1[h];const o=h*IN;for(let c=0;c<nz.n;c++){const i=nz.ix[c];t+=W1[o+i]*s[i]}base[h]=t}
  const out=new Array(opts.length);
  for(let idx=0;idx<opts.length;idx++){const op=opts[idx],a=op.a,k=op.id?(ix.get(op.id)||0):0,ek=k*H;
    const tab=net.ep2&&a[RL_STRAT_COL]===1?net.ep2:ep;
    for(let h=0;h<H;h++){let t=base[h]+tab[ek+h];const o=h*IN+S;for(let i=0;i<A;i++){const av=a[i];if(av)t+=W1[o+i]*av}h1[h]=t>0?t:0}
    let z=b3;for(let j=0;j<H2;j++){let t=b2[j];const o=j*H;for(let h=0;h<H;h++)t+=W2[o+h]*h1[h];if(t>0)z+=w3[j]*t}
    if(net.strat&&a[RL_HARD_COL])z+=net.strat.prior*a[RL_HARD_COL];
    if(net.tgtLin){const tl=net.tgtLin,nl=tl.length;for(let i=0;i<nl;i++){const av=a[RL_AI+i];if(av)z+=tl[i]*av}}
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
        if(flips&&gene.flip)dz+=gene.flip*(ctx.myCtl+1>=overthrowNeed(ctx.oppMaxCtl)?1.6:1.0);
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
  // Dec 25 league step: forced-removal opponents (AlphaStar-style forced strategy). Heavy bonus to buying/activating disrupting cards and aiming harm at enemies.
  removal:{rem:5,disrupt:0.6,harm:1.2,buyNone:-0.4,k:5},
  removal2:{rem:2.5,disrupt:0.5,harm:0.9,atk:0.15,buyAtk:0.3,flip:0.6,k:4},
  // Dec 28 blind-spot challengers: aggressive auction bidders, Classified reactive trappers, corp/draw engines.
  auction_shark:{disrupt:0.4,harm:0.8,wagerPop:0.9,k:5},
  cls_trapper:{clsHold:1.6,disrupt:0.7,expose:1.0,harm:1.1,k:5},
  engine_builder:{cost:0.35,money:1.1,draw:0.9,corp:1.0,syn:1.4,buyNone:-1.0,hold:0.8,k:4},
};
const RL_REMOVAL_IDS=new Set(["redact", "assassinate", "semi-auto-assault-rifle", "molotov-cocktail", "baby-rattler", "transition", "space-laser", "unalive-vest", "alien", "pride-boys", "private-island-manager", "deep-state", "voter-id", "voter-fraud", "ufo"]); // 'rem' persona weight: true removal cards (kill / silence / steal / purge an enemy card)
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
  const overthrowNext=ctl[p.idx]+1>=overthrowNeed(Math.max(0,...ctl.filter((_,i)=>i!==p.idx)));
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
          if(tg){if(tg.moneyGain||tg.corp||tg.extraBuy)x+=w.money||0;if(tg.corp&&w.corp)x+=w.corp;if(tg.draw)x+=w.draw||0;if(tg.disrupt)x+=w.disrupt||0}
          if(w.clsHold&&a[32]===1)x+=w.clsHold;
          if(w.rem&&RL_REMOVAL_IDS.has(op.id))x+=w.rem;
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
        if(tg.disrupt)x+=w.disrupt||0;if(tg.moneyGain||tg.corp)x+=w.money||0;if(w.rem&&op.id&&RL_REMOVAL_IDS.has(op.id))x+=w.rem;
      }else if(type==='vote'&&w.beat){
        x+=a[45]>0?w.beat*(a[45]-0.8*a[44]):-0.5*w.beat*a[44];
      }else if(type==='choose'&&w.wagerPop&&a[RL_A_CF5B+10]===1){
        x+=w.wagerPop*(a[RL_A_CF5B+11]-0.2)*(a[RL_A_CF5B+12]===1?-0.5:1);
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
  if(ai.gene&&!opts.strat)_rlGeneAdjust(p,type,opts,z,ai.gene,s,net);
  if(ai.persona&&!opts.strat)_rlPersonaAdjust(p,type,opts,z,ai.persona);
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
    const recEnt={bd,s,o:opts.map(o=>[o.id?(net.ix.get(o.id)||0):0,o.a]),k,lp:lpVal,t:RL_TYPES.indexOf(type),id:chosenId,wp,sq,sims:simsUsed,rq:sq>=-0.5?sq:wp,qs:qStd};
    if(ai.recOracle)recEnt.so=_rlOracleState(p);
    ai.buf.push(recEnt);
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
      const opts=[],acts=[];const clsOk=!G.ui.classifiedPlayed&&p.classified.length<2&&!(G.campaign&&!G.campaign.features.classified);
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
function rlBuyFrom(p,idxs,slots=[]){
  _rlDSnap=_rlBuildDSnap(p);
  try{const add=id=>(C(id).cost||0)/Math.max(1,p.money);
    const opts=idxs.map(i=>rlOpt('buy',p,{id:G.shop[i],add:G.campaign?campaignPrice(G.shop[i],i)/Math.max(1,p.money):add(G.shop[i])}));
    for(const x of slots)opts.push(rlOpt('buy',p,{id:x.id,add:add(x.id),slot:{d:x.d,i:x.i}}));
    opts.push(rlOpt('buy',p,{none:1}));const k=rlPick(p,'buy',opts);
    if(k<idxs.length)return idxs[k];const x=slots[k-idxs.length];return x?{d:x.d,i:x.i}:null}finally{_rlDSnap=null}
}
// shop cards held by Districts that p may buy right now (same test as core.js buyPhase / slotClick)
function rlSlotCands(p){
  const out=[];if(typeof slotRule!=='function')return out;
  G.districts.forEach((D,d)=>{if(!D.slot||!D.slot.length||!slotRule(d).buy||slotCtl(d)!==p.idx)return;
    D.slot.forEach((id,i)=>{if(C(id).cost<=p.money&&!(p._nbR===G.round&&(p._noBuy||[]).includes(id)))out.push({d,i,id})})});
  return out;
}
function rlBuy(p){
  if(!(typeof _ismInSearch!=='undefined'&&_ismInSearch)&&typeof aiTryShopRefresh==='function')aiTryShopRefresh(p);
  const idxs=[];G.shop.forEach((id,i)=>{if((G.campaign?campaignPrice(id,i):C(id).cost)<=p.money&&!(p._nbR===G.round&&(p._noBuy||[]).includes(id)))idxs.push(i)});
  const net=(p.ai&&p.ai.net)||RL.net,slots=net&&net.slotBuys?rlSlotCands(p):[]; // only nets saved with the idea inputs
  return idxs.length||slots.length?rlBuyFrom(p,idxs,slots):null;
}
// The 620 weights were trained with a harm bit read from the prompt title (not the prompt descriptor): keep that exact rule.
function rlHarmful(t){return /kill|purge|silence|lose|loses|remov|discard|−|-\d|take control|swap|classif/i.test(t)&&!/gain|gets \+|\+\d/i.test(t.replace(/lose[s]? \d+ popularity/,''))}
function rlPickCard(p,title,cards,optional,desc){
  _rlDSnap=_rlBuildDSnap(p);
  try{const harm=rlHarmful(title)?1:0;
    const teff={title,desc};
    const opts=cards.map(c=>rlOpt('target',p,{id:c.id,c,d:inPlay(c)?districtOf(c):null,harm,optional:optional?1:0,teff}));
    if(optional)opts.push(rlOpt('target',p,{none:1,harm,optional:1,teff}));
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
    for(let k=1;k<=myCtl&&localCost()*k<=f;k++)set.add(Math.max(0,f-localCost()*k));
    const step=Math.max(1,Math.floor(f/(RL_MAXOPT-8)));
    for(let a=0;a<=f&&set.size<RL_MAXOPT;a+=step)set.add(a);
    amts=[...set].sort((a,b)=>a-b);
  }
  _rlDSnap=_rlBuildDSnap(p);
  try{
  const opts=amts.map(amt=>{
    const rem=f-amt,locs=Math.min(myCtl,Math.floor(rem/localCost())),bank=rem-localCost()*locs;
    const beats=amt>maxOppFist?1:(amt===maxOppFist&&p.pop>maxOppPop?0.8:0);
    return rlOpt('vote',p,{amt,voteF:[amt/Math.max(1,f),beats,locs/3,bank/5,maxOppFist/10]});
  });
  const k=rlPick(p,'vote',opts);
  return opts[k].amt;
  }finally{_rlDSnap=null}
}
function rlPickDistrict(p,title,ds,desc){
  _rlDSnap=_rlBuildDSnap(p);
  try{const harm=(desc&&desc.harm?1:0)||(/kill all|-\d|−/i.test(title)||rlHarmful(title)?1:0);
    return ds[rlPick(p,'district',ds.map(d=>rlOpt('district',p,{d,harm})))]}finally{_rlDSnap=null}
}

// Policy enactment and Classified responses (only "strat" nets): the net scores the options, with the Hard AI's pick as a prior.
function rlPickStrat(p,kind,options,hardValue,desc){
  if(options.length<2)return hardValue;
  _rlDSnap=_rlBuildDSnap(p);
  try{
    const opts=options.map(o=>{const v=o.value,hard=v===hardValue?1:0;
      if(kind==='policy'){const disc=v==null||v<0;return rlOpt('choose',p,{d:disc?null:v,pol:disc?null:desc.policy,strat:{hard,discard:disc?1:0}})}
      const c=v&&v.uid?v:null;return rlOpt('choose',p,{id:c?c.id:null,c,strat:{hard,playCls:c?1:0,pass:c?0:1}})});
    opts.strat=true;
    return options[rlPick(p,'choose',opts)].value;
  }finally{_rlDSnap=null}
}

/* Formerly scripted choices (cf5b). Every option carries the scripted bot's pick as ch.hard; a new net starts with a large
   skip weight on it (tgtLin), so it first plays exactly like the scripted bot and training moves it from there. */
const RL_CHOICE_KINDS=new Set(['chooseOne','handCard','refresh','shopPlay','corpYield','voteSpend','activateWhich','player','wager','faction','cardName','corp','multiMove','ucMove','deepState','actOrder']);
function rlChoiceKind(kind,vals){
  if(RL_CHOICE_KINDS.has(kind))return kind;
  if(kind==='manipulate'||kind==='policy'||kind==='clsReveal'||kind==='buy'||kind==='human')return null;
  if(vals.length&&vals.every(v=>typeof v==='boolean'))return 'yesno';
  if(vals.some(v=>v&&v.hand&&v.idx!=null))return 'player';
  return null}
function rlPickChoice(p,kind,options,hardValue,desc){
  if(options.length<2)return hardValue;
  if(kind==='wager'&&options.length>RL_MAXOPT){
    const mx=options[options.length-1].value;const keep=new Set([0,1,2,3,4,5,hardValue,mx]);
    for(const q of G.players)if(q!==p&&desc){const oppB=desc.res==='money'?(q.money||0):Math.max(0,(q.pop||0)+9);keep.add(Math.min(mx,oppB));keep.add(Math.min(mx,oppB+1))}
    const step=Math.max(1,Math.ceil(options.length/(RL_MAXOPT-12)));for(let i=0;i<options.length;i+=step)keep.add(options[i].value);
    options=options.filter(o=>keep.has(o.value)).slice(0,RL_MAXOPT);
    if(!options.some(o=>o.value===hardValue))return hardValue;
  }
  const n=options.length,prev=_rlDSnap;_rlDSnap=_rlBuildDSnap(p);
  const maxOppB=(kind==='wager'&&desc)?Math.max(0,...G.players.filter(q=>q!==p).map(q=>desc.res==='money'?(q.money||0):Math.max(0,(q.pop||0)+9))):0;
  const maxSelfB=(kind==='wager'&&desc)?Math.max(1,desc.res==='money'?p.money:(p.pop+10)):1;
  try{
    const opts=options.map((o,i)=>{
      const extra={kind,hard:o.value===hardValue,n,idx:i,val:o.value,label:o.label};
      if(desc){
        if(desc.card)extra.card=desc.card;
        if(kind==='corpYield'&&desc.opts&&desc.opts[o.value])extra.corpRes=desc.opts[o.value].res;
        if(kind==='wager'){const bid=+o.value||0;extra.bidFrac=Math.min(1,bid/maxSelfB);extra.hits10=(desc.res!=='money'&&p.pop-bid<=-10);extra.beatsOpp=bid>=maxOppB}
      }
      return rlOpt('choose',p,{cho:extra,d:(desc&&desc.d!=null)?desc.d:null})});
    opts.strat=true;
    return options[rlPick(p,'choose',opts)].value;
  }finally{_rlDSnap=prev}
}
const _rlNetChoice=p=>{if(!isRL(p)||(typeof _ismInSearch!=='undefined'&&_ismInSearch))return false;const net=p.ai.net||RL.net;return !!(net&&net.choice)};
{ // activation order: the scripted bot activates a random ready card (Manipulate cards first); a choice net picks which card goes next
  const _aa=aiActivate;
  aiActivate=async function(p){
    if(!_rlNetChoice(p))return _aa(p);
    const w=p.ai.w;
    for(let guard=0;guard<30;guard++){
      const cs=G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx&&c.faceUp&&(!c.activated||ownLeftNow(c)||extraLeft(c)>0)&&!c.silenced&&def(c).act&&c.__skipR!==G.round&&actPayable(c,p));
      if(!cs.length)break;
      const actPri=c=>{const js=JSON.stringify((def(c).rule&&def(c).rule.abilities)||[]);if(js.includes('manipulate'))return 4;if(js.includes('"money"')||js.includes('"res":"money"'))return 3;if(js.includes('massZone')||c.id==='voter-id'||c.id==='info-radio-host')return 0;if(js.includes('playFromHand'))return 2.5;if(js.includes('"pay"'))return 1;return 2};
      const hard=cs.slice().sort((a,b)=>actPri(b)-actPri(a))[0];
      const c=cs.length>1?rlPickChoice(p,'actOrder',cs.map(x=>({value:x,label:''})),hard):hard;
      const _acts=(def(c).rule&&def(c).rule.abilities||[]).filter(a=>a.on==='activate'&&(!a.if||typeof cond!=='function'||cond(a.if,{p,card:c,d:districtOf(c)})));
      const _hasPayable=!_acts.length||_acts.some(a=>!a.pay||((!a.pay.pop||p.pop-a.pay.pop>=w.popFloor)&&(!a.pay.money||p.money>=a.pay.money)));
      if(!_hasPayable){c.__skipR=G.round;continue}
      if(!aiWantsActivate(c,p)){c.__skipR=G.round;continue}
      await applyTool(c,'act');await flushPending();await pause();if(G.over)return;
    }
    if(typeof aiActivateExtras==='function')await aiActivateExtras(p);
    else{
      for(const c of [...p.hand,...p.discard,...p.purged,...p.classified])if(canZoneAct(c,p)){const a=zoneActs(c).find(a=>zoneActOK(c,a,p));if(a){await useZoneAct(c,a,p);await flushPending();await pause();if(G.over)return}}
      for(const D of G.districts)for(const k of D.corps.slice())if(k.owner===p.idx&&!k.used&&D.corps.includes(k)){await aiCorpActivate(p,D,k);await pause();if(G.over)return}
    }
  };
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
  // Hang guard: a Classified card can put itself straight back (Redact reveals, activates and classifies itself), and
  // engine.js responseWindow then offers it again forever. An AI reveals the same card at most RL_REVEAL_CAP times per round.
  const RL_REVEAL_CAP=2;
  const capped=v=>v&&v.uid!=null&&v.__revR===G.round&&v.__revN>=RL_REVEAL_CAP;
  const _ch=aiChoose;aiChoose=function(p,title,options,desc){
    if(desc&&desc.kind==='clsReveal'){
      const v=pick(p,title,options.filter(o=>!capped(o.value)),desc);
      if(v&&v.uid!=null){if(v.__revR!==G.round){v.__revR=G.round;v.__revN=0}v.__revN++}
      return v}
    return pick(p,title,options,desc)};
  function pick(p,title,options,desc){
    if(isRL(p)&&desc&&desc.kind==='buy'){const ok=options.filter(o=>!o.disabled&&o.value!=null&&G.shop[o.value]);if(ok.length)return rlBuyFrom(p,ok.map(o=>o.value))}
    const v=_ch(p,title,options,desc);
    const kind=desc&&desc.kind;
    if(_rlNetChoice(p)){const ok=options.filter(o=>!o.disabled),ck=rlChoiceKind(kind,ok.map(o=>o.value));
      if(ck&&ok.length>1&&ok.some(o=>o.value===v))return rlPickChoice(p,ck,ok,v,desc)}
    if((kind==='policy'||kind==='clsReveal')&&isRL(p)&&!(typeof _ismInSearch!=='undefined'&&_ismInSearch)){
      const net=p.ai.net||RL.net;if(net&&net.strat)return rlPickStrat(p,kind,options.filter(o=>!o.disabled),v,desc)}
    return v}
  if(typeof aiWantsActivate==='function'){const _wa=aiWantsActivate;aiWantsActivate=function(c,p,...r){if(!isRL(p))return _wa(c,p,...r);
    if(typeof aiSpecialActOK==='function'){if(!aiSpecialActOK(c,p))return false}
    else if(c.id==='silence'&&!allInPlay().some(t=>t.owner!==p.idx&&silenceable(t)))return false;
    const d=inPlay(c)?districtOf(c):null,prev=_rlDSnap;_rlDSnap=_rlBuildDSnap(p);
    try{return rlPick(p,'activate',[rlOpt('activate',p,{id:c.id,c,d,yes:1}),rlOpt('activate',p,{id:c.id,c,d,no:1})])===0}finally{_rlDSnap=prev}}}
  const _mk=makeAI;makeAI=function(level,w){if(typeof level==='string'&&level.startsWith('rl-')&&RL_PERSONAS[level.slice(3)])return rlPersonaAI(level.slice(3));if(level==='rl'){const a=_mk('hard');a.level='rl';a.rl=true;a.temp=0.3;a.gene=(typeof RL_WEIGHTS!=='undefined'&&RL_WEIGHTS&&RL_WEIGHTS.meta&&RL_WEIGHTS.meta.bestGene&&RL_WEIGHTS.meta.bestGene.apply)?RL_WEIGHTS.meta.bestGene:null;if(!RL.net)a.rl=false;return a}return _mk(level,w)};
  if(typeof drawNames==='function'){const _dn=drawNames;drawNames=function(){_dn();if(!RL.net)return;
    document.querySelectorAll('select[id^="who"]').forEach((s,idx)=>{const o=document.createElement('option');o.value='rl';o.textContent='AI: Hardest (Champion)';s.insertBefore(o,s.querySelector('option[value="online"]'));if(idx>0)s.value='rl';if(typeof syncSeatAvatarLock==='function')syncSeatAvatarLock(idx)})};
    const npEl=typeof document!=='undefined'&&document.getElementById('np');if(npEl)npEl.onchange=drawNames;
    try{if(document.querySelector('select[id^="who"]'))drawNames()}catch(e){}}
}
if(typeof RL_WEIGHTS!=='undefined')RL.net=rlLoad(RL_WEIGHTS);
if(RL.net&&typeof drawNames==='function')try{drawNames()}catch(e){}

/* ---------- training support (used by rl/rollout.cjs in a headless browser) ---------- */
function rlCardList(){return Object.keys(CARDS).filter(k=>k!=='card-back'&&!CARDS[k].campaign).sort()} // campaign-only cards stay out, so nets keep their card table
function _rlOracleState(p){
  let hA=0,hV=0,hD=0,hR=0,cA=0,cV=0,cS=0,cK=0,fdA=0,fdV=0,dtA=0,dtV=0,dAvg=0,dCnt=0,oppM=0,trueAtk=0,hidThr=0;
  for(const q of G.players){if(q===p)continue;
    oppM=Math.max(oppM,(q.money||0)-(p.money||0));
    for(const c of q.hand){const ci=rlCardInfo(c.id);if(!ci)continue;hA+=ci.atk;hV+=ci.votes;hD+=ci.disrupt;hR+=ci.reactive;if(ci.silence||ci.kill)hidThr++}
    for(const c of q.classified){const ci=rlCardInfo(c.id);if(!ci)continue;cA+=ci.atk;cV+=ci.votes;cS+=ci.silence;cK+=ci.kill;hidThr++}
    const td=q.deck&&q.deck.length?q.deck[q.deck.length-1]:null;
    if(td){const ci=rlCardInfo(td.id);if(ci){dtA=Math.max(dtA,ci.atk);dtV=Math.max(dtV,ci.votes)}}
    for(const c of q.deck){const ci=rlCardInfo(c.id);if(ci){dAvg+=ci.votes*1.5+ci.atk;dCnt++}}
    let qAtk=0;for(const D of G.districts){for(const c of D.cards){if(c.owner===q.idx&&!c.faceUp){const ci=rlCardInfo(c.id);if(ci){fdA+=ci.atk;fdV+=ci.votes;qAtk+=ci.atk}}else if(c.owner===q.idx&&c.faceUp)qAtk+=atkOf(c)}}
    trueAtk=Math.max(trueAtk,qAtk);
  }
  return [hA/10,hV/5,hD/3,hR/3,cA/5,cV/3,cS/2,cK/2,fdA/10,fdV/5,dtA/5,dtV/3,dCnt?dAvg/(dCnt*5):0,oppM/10,trueAtk/15,hidThr/4];
}
function rlAgent(net,temp,rec,gene=null,recOracle=false){const a=_rlHard();a.level='rl';a.rl=true;a.net=net;a.temp=temp;a.rec=rec;a.recOracle=!!recOracle;a.gene=gene;a.buf=[];return a}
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
async function rlRollout({games=32,mix={self:0.5,hard:0.35,medium:0.05,snap:0.1},sizes={2:1},temp=1,pool='auto',extraRate=0,genes=null,snapProbs=null,searchRate=0,searchBudget=35,searchSimBudget=null,searchPhaseSimBudgets=null,searchWallCapMult=null,searchTempEarly=null,searchTempLate=null,searchTempSwitchRound=null,searchAlgo=null,searchDepth=null,searchRolloutRounds=null,searchGumbelK=null,searchCVisit=null,searchCScale=null,searchAdaptive=null,searchDets=4,searchIters=16,searchPhases=null,searchPhaseBudgets=null,logSearch=false,logConfidence=false,oracleCritic=false,runName='gpu1',cycle=0,workerId=0,netIter=0,seeds=null,matchups=null,vpRange=null,freeCard=null,personas=null}={}){
  const net=RL.train,snap=RL.snap||net,poolNets=(RL.snapPool&&RL.snapPool.length)?RL.snapPool:[snap];
  // Rolling / PFSP Opponent Pool
  const pickOldSnap=()=>{
    if(Array.isArray(snapProbs)&&snapProbs.length===poolNets.length&&poolNets.length>1){
      let tot=0;for(let i=0;i<snapProbs.length;i++)tot+=Math.max(0,snapProbs[i]||0);
      if(tot>0){let r=Math.random()*tot;for(let i=0;i<poolNets.length;i++){r-=Math.max(0,snapProbs[i]||0);if(r<=0)return poolNets[i]}return poolNets[poolNets.length-1]}
    }
    return poolNets[Math.floor(Math.random()*poolNets.length)];
  };
  const S=[],O=[],I=[],OF=[0],K=[],LP=[],R=[],T=[],GID=[],SQ=[],GID64=[],CYCLE=[],NETITER=[],SIMS=[],ROOTQ=[],QSTD=[],VPM=[],SO=[],searchLog=[],confRecords=[];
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
    // Puzzle practice (Dec 25): replay a saved "win this turn" position (seeded game, frozen puzzle net at temp 0, nothing recorded) up to round pz.r,
    // then both seats switch to the learner (temp, recorded) for the rest of the game. Puzzles come from RL.puzzles (weights w), prefix net RL.puzNet.
    const pzc=personas&&personas.puzzles;let pz=null;
    if(pzc&&pzc.rate>0&&RL.puzzles&&RL.puzzles.length&&RL.puzNet&&n===2&&!mSpec&&!logConfidence&&!(Array.isArray(seeds)&&seeds[g]!=null)&&Math.random()<pzc.rate){
      let tot=0;for(const q of RL.puzzles)tot+=q.w||1;let r=Math.random()*tot;for(const q of RL.puzzles){r-=q.w||1;if(r<=0){pz=q;break}}if(!pz)pz=RL.puzzles[RL.puzzles.length-1];
    }
    const persona=(!pz&&personas&&personas.rate>0&&n===2&&!mSpec&&!logConfidence&&!(Array.isArray(seeds)&&seeds[g]!=null)&&Math.random()<personas.rate)?pNames[Math.floor(Math.random()*pNames.length)]:null;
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
      if(pz)return rlAgent(net,temp,true,null,oracleCritic);
      if(i===me){const a=rlAgent(net,temp,true,activeGene,oracleCritic);if(useSearch){a.search=true;if(logSearch)a.logSearch=true}else a.search=false;return a}
      if(persona){const a=rlAgent(net,temp,false,null);a.persona=persona;a.search=false;return a}
      if(kind==='self'){const a=rlAgent(net,temp,true,null,oracleCritic);if(logSearch&&searchRate>=1){a.search=true;a.logSearch=true}else a.search=false;return a}
      if(kind==='league'){const a=Math.random()<0.72?rlAgent(net,temp,false):rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      if(kind==='snap'){const a=rlAgent(pickOldSnap(),temp,false);a.search=false;return a}
      return makeAI(kind==='medium'?'medium':(kind==='overthrow'?'overthrow':'hard'));
    });
    if(logConfidence&&n===2)_rlConfLog=[];
    // Free-card augmentation (training games only: never seeded/matchup/confidence games): both players get one same-cost shop card shuffled into their starting deck.
    const fcPick=(!pz&&freeCard&&freeCard.rate>0&&n===2&&!mSpec&&!logConfidence&&!(Array.isArray(seeds)&&seeds[g]!=null)&&Math.random()<freeCard.rate)?(freeCard.mode==='pair'?_rlFreePickPair(freeCard,pool):_rlFreePick(freeCard,pool)):null;
    if(fcPick&&freeCard.midRate>0&&Math.random()<freeCard.midRate){const mr=freeCard.midRounds||[2,5];fcPick.mid=mr[0]+Math.floor(Math.random()*(mr[1]-mr[0]+1))} // step 3: free card arrives in hand at round `mid` instead of in the starting deck
    const fcChk={};let fcVp=0;
    let out;
    try{
      if(pz){
        for(let i=0;i<2;i++){const a=seats[i];a.__pzLearn={net:a.net,temp:a.temp,rec:a.rec,gene:a.gene};a.net=RL.puzNet;a.temp=0;a.rec=false;a.gene=null;a.search=false}
        _rlPzSwitch={r:pz.r,seats,done:false};st.puzzles=(st.puzzles||0)+1;
        try{out=await rlPlaySeeded(seats,pz.seed>>>0,{pool})}finally{_rlPzSwitch=null}
        for(const a of seats)if(!a.rec){a.buf=[]} // switch never happened (game ended earlier): record nothing
        if(out.winner===pz.s&&out.rounds===pz.r)st.puzzleSolved=(st.puzzleSolved||0)+1;
      }
      else if(Array.isArray(seeds)&&seeds[g]!=null){out=await rlPlaySeeded(seats,gameSeed,{pool,vpRange})}
      else if(fcPick){const vpT=_rlPickVp(vpRange);fcVp=vpT||(typeof VP_DEFAULT!=='undefined'?VP_DEFAULT:15);out=await _rlSimGameFree(seats,pool,vpT,fcPick,fcChk)}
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
        if(oracleCritic&&d.so){for(let q=0;q<16;q++)SO.push(d.so[q]||0)}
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
  if(oracleCritic&&SO.length===K.length*16){outObj.SO=b64(Float32Array.from(SO))}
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
let _rlPzSwitch=null;
{ // step 3 hook: hand the mid-game free card(s) out right after the Upkeep draw of round G.__midFree.r (public: added to the card ledger like a buy)
  const _dc=drawCards;
  drawCards=function(p,n){const r=_dc(p,n);try{const z=_rlPzSwitch;if(z&&!z.done&&G&&G.round===z.r){z.done=true;for(const a of z.seats){const L=a.__pzLearn;if(L){a.net=L.net;a.temp=L.temp;a.rec=L.rec;a.gene=L.gene;a.buf=[]}}}}catch(e){}try{const m=G&&G.__midFree;if(m&&p&&G.round===m.r&&!m.given[p.idx]){m.given[p.idx]=true;for(const id of m.free[p.idx]){p.hand.push(mk(id,p.idx));const l=G.__pubLedger&&G.__pubLedger[p.idx];if(l)l[id]=(l[id]||0)+1}}}catch(e){}return r};
}
function _rlSimGameFree(seats,pool,vp,pick,chk){
  const SEN='__free_card__';
  const free=pick.mode==='pair'?(pick.seatA===0?[pick.P,pick.Q]:[pick.Q,pick.P]):(pick.seatA===0?[[pick.a],[pick.b]]:[[pick.b],[pick.a]]);
  if(pick.mid>0){ // mid-game mode: no change to the starting deck; each seat gets its free card(s) in hand at the start of round pick.mid (see drawCards hook)
    const pr=simGame(seats,pool,vp);
    try{G.__midFree={r:pick.mid,free,given:G.players.map(()=>false)};chk.ok=true;chk.mid=pick.mid;chk.sizes=G.players.map(q=>q.deck.length+q.hand.length+q.discard.length)}catch(e){chk.err=String(e)}
    return pr;
  }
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
