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
const RL_TYPES=['lay','buy','target','district','activate','choose'];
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
  return s;
}
const RL_SD=48,RL_AD=43;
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
// flags (6) + decision type (6)
function rlOpt(type,p,{id=null,c=null,d=null,add=0,none=0,cls=0,yes=0,no=0,harm=0,optional=0}={}){
  const a=[];rlCardF(a,id,c,p);rlDistF(a,d,p,add);a.push(none,cls,yes,no,harm,optional);
  for(let i=0;i<RL_TYPES.length;i++)a.push(RL_TYPES[i]===type?1:0);
  return {id,a,d};
}

/* ---------- the network ---------- */
function rlLoad(w){
  if(!w||!w.dims)return null;const {S,A,E,H,H2}=w.dims;if(S!==RL_SD||A!==RL_AD)return null;
  const IN=S+A+E;const n={...w.dims,cards:w.cards,ix:new Map(w.cards.map((id,i)=>[id,i+1]))};
  const W1=Float32Array.from(w.W1),b1=Float32Array.from(w.b1),emb=Float32Array.from(w.emb);
  n.W1=W1;n.b1=b1;n.W2=Float32Array.from(w.W2);n.b2=Float32Array.from(w.b2);n.w3=Float32Array.from(w.w3);n.b3=w.b3[0];
  // project every card's embedding through the first layer once
  const nc=w.cards.length+1;n.ep=new Float32Array(nc*H);
  for(let k=0;k<nc;k++)for(let h=0;h<H;h++){let t=0;for(let e=0;e<E;e++)t+=W1[h*IN+S+A+e]*emb[k*E+e];n.ep[k*H+h]=t}
  if(w.V1&&w.vb1&&w.v2&&w.vb2){n.VH=w.vb1.length;n.V1=Float32Array.from(w.V1);n.vb1=Float32Array.from(w.vb1);n.v2=Float32Array.from(w.v2);n.vb2=w.vb2[0]}
  n.wpaPriors=(w.meta&&w.meta.wpaPriors)||null;
  n.IN=IN;return n;
}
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
function _rlHasCorpAb(cd){
  const r=cd&&cd.rule;if(!r||!r.abilities)return false;
  let v=_rlRuleTags.get(r);
  if(v===undefined){v=/corp/i.test(JSON.stringify(r.abilities));_rlRuleTags.set(r,v)}
  return v;
}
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
  let oppBuyAtk=0,oppBuyVotes=0;
  const countOpp=(c)=>{if(typeof STARTER_IDS!=='undefined'&&STARTER_IDS.includes(c.id))return;const cd=CARDS[c.id];if(!cd)return;oppBuyAtk+=typeof cd.atk==='number'?cd.atk:0;oppBuyVotes+=(cd.rule&&cd.rule.votes)||0};
  for(let i=0;i<G.players.length;i++){const q=G.players[i];if(q===p)continue;for(let j=0;j<q.discard.length;j++)countOpp(q.discard[j])}
  for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let i=0;i<cs.length;i++)if(cs[i].faceUp&&cs[i].owner!==p.idx)countOpp(cs[i])}
  let bestPlus2=0,bestNow=0;
  for(let i=0;i<G.shop.length;i++){const cd=CARDS[G.shop[i]];if(!cd)continue;const nv=((cd.rule&&cd.rule.votes)||0)*1.6+(typeof cd.atk==='number'?cd.atk:0)*0.7;
    if(cd.cost<=p.money)bestNow=Math.max(bestNow,nv);if(cd.cost<=p.money+2)bestPlus2=Math.max(bestPlus2,nv)}
  let myBoardVotes=0,oppMaxVotes=0;
  for(let i=0;i<G.players.length;i++){const q=G.players[i];let pv=0;for(let d=0;d<G.districts.length;d++){const cs=G.districts[d].cards;for(let j=0;j<cs.length;j++)if(cs[j].owner===q.idx&&cs[j].faceUp)pv+=typeof votesOn==='function'?votesOn(cs[j]):0}if(q===p)myBoardVotes=pv;else if(pv>oppMaxVotes)oppMaxVotes=pv}
  const presClose=Math.abs(myBoardVotes-oppMaxVotes)<=2?1:0;
  return {VW,urgent,myCtl,oppMaxCtl,facOwned,ownedSet,topFacs,oppBuyAtk,oppBuyVotes,presClose,extraDrawMoney:Math.max(0,bestPlus2-bestNow)};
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
    }
    if(dz)z[i]+=dz;
  }
}
// Pick one option. While training (ai.rec) every choice is recorded for PPO.
function rlPick(p,type,opts){
  if(opts.length===1)return 0;
  let idx=null;
  if(opts.length>RL_MAXOPT){idx=opts.map((_,i)=>i);const last=idx.pop();idx=shuffle(idx).slice(0,RL_MAXOPT-1);idx.push(last);opts=idx.map(i=>opts[i])}
  const ai=p.ai,net=ai.net||RL.net;const s=rlState(p);
  const z=rlLogits(net,s,opts);
  if(ai.gene)_rlGeneAdjust(p,type,opts,z,ai.gene,s,net);
  const T=(ai.temp??0.3)*(ai.gene&&ai.gene.tempScale?ai.gene.tempScale:1);
  let k=0,m=z[0];for(let i=1;i<z.length;i++)if(z[i]>m){m=z[i];k=i}
  let lse=0;
  if(T>0){
    const e=new Array(z.length);let tot=0;
    for(let i=0;i<z.length;i++){const v=Math.exp((z[i]-m)/T);e[i]=v;tot+=v}
    let r=Math.random()*tot;k=e.length-1;for(let i=0;i<e.length;i++){r-=e[i];if(r<=0){k=i;break}}
  }
  if(ai.rec){let sum=0;for(let i=0;i<z.length;i++)sum+=Math.exp(z[i]-m);lse=m+Math.log(sum);
    const chosenId=opts[k]&&opts[k].id?opts[k].id:null;
    const wp=net&&net.V1?rlWP(net,s):0.5;
    ai.buf.push({s,o:opts.map(o=>[o.id?(net.ix.get(o.id)||0):0,o.a]),k,lp:z[k]-lse,t:RL_TYPES.indexOf(type),id:chosenId,wp})}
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
async function rlRollout({games=32,mix={self:0.5,hard:0.35,medium:0.05,snap:0.1},sizes={2:0.7,3:0.15,4:0.15},temp=1,pool='auto',extraRate=0,genes=null}={}){
  const net=RL.train,snap=RL.snap||net;
  const S=[],O=[],I=[],OF=[0],K=[],LP=[],R=[],T=[],GID=[];
  const st={games:0,wins:0,decided:0,vsHard:[0,0],rounds:0,hung:0,dec:0,geneStats:{},cardWpa:{},pairWpa:{}};
  const pickK=o=>{let r=Math.random();for(const [k,v] of Object.entries(o)){r-=v;if(r<=0)return k}return Object.keys(o)[0]};
  const gList=Array.isArray(genes)&&genes.length?genes:null;
  for(let g=0;g<games;g++){
    const n=+pickK(sizes),kind=pickK(mix);const me=Math.floor(Math.random()*n);
    const useExtra=!!(gList&&extraRate>0&&Math.random()<extraRate);
    const activeGene=useExtra?gList[Math.floor(Math.random()*gList.length)]:null;
    const seats=Array.from({length:n},(_,i)=>i===me||kind==='self'?rlAgent(net,temp,true,i===me?activeGene:null):kind==='snap'?rlAgent(snap,temp,false):makeAI(kind==='medium'?'medium':'hard'));
    const out=await simGame(seats,pool);st.games++;st.rounds+=G?G.round:0;if(out.hung)st.hung++;
    const VW=rlVW();
    out.players.forEach((pl,i)=>{const a=seats[i];if(!a.rec)return;
      const best=Math.max(...out.players.filter((_,j)=>j!==i).map(q=>q.vp));
      const shaped=Math.max(-1,Math.min(1,(pl.vp-best)/VW));
      const r=out.winner==null?0.5*shaped:(out.winner===i?1:-1)*0.75+0.25*shaped;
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
        for(let q=0;q<d.s.length;q++)S.push(d.s[q]);K.push(d.k);LP.push(d.lp);R.push(r);T.push(d.t);GID.push(g*4+i);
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
      st.dec+=a.buf.length;a.buf=[]});
  }
  const b64=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
  return {N:K.length,M:I.length,SD:RL_SD,AD:RL_AD,stats:st,
    S:b64(Float32Array.from(S)),O:b64(Float32Array.from(O)),I:b64(Int32Array.from(I)),OF:b64(Int32Array.from(OF)),
    K:b64(Int32Array.from(K)),LP:b64(Float32Array.from(LP)),R:b64(Float32Array.from(R)),T:b64(Int32Array.from(T)),GID:b64(Int32Array.from(GID))};
}
// Win rate of the training net (low temperature) against an AI level, 2 players, seats alternating.
async function rlEval(n=50,level='hard',temp=0.3,oppNet=null,gene=null,oppGene=null){let w=0,l=0,t=0;
  for(let g=0;g<n;g++){const me=g%2;const seats=[0,1].map(i=>i===me?rlAgent(RL.train,temp,false,gene):oppNet?rlAgent(oppNet,temp,false,oppGene):makeAI(level));
    const out=await simGame(seats,'auto');if(out.winner==null)t++;else if(out.winner===me)w++;else l++}
  return {w,l,t}}
