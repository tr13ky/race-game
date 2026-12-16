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
const rlVW=()=>typeof vpWin==='function'?vpWin():(typeof VP_WIN!=='undefined'?VP_WIN:20);

/* ---------- features (only what the deciding player can see) ---------- */
function rlOwned(p){return [...p.deck,...p.discard,...p.hand,...p.classified,...G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx)]}
function rlState(p){
  const s=[],VW=rlVW(),opps=G.players.filter(q=>q!==p);
  const mx=f=>Math.max(...opps.map(f));
  s.push(G.round/20,p.vp/VW,p.money/10,p.pop/10,p.deck.length/20,p.hand.length/10,p.discard.length/20,p.classified.length/2);
  const own=rlOwned(p);s.push(own.length/30);
  s.push(mx(q=>q.vp)/VW,opps.reduce((t,q)=>t+q.vp,0)/opps.length/VW,mx(q=>q.pop)/10,opps.length===1?1:0,opps.length===2?1:0,opps.length===3?1:0,G.president===p.idx?1:0);
  let myV=0,opV=0;
  for(let d=0;d<3;d++){const D=G.districts[d];if(!D){s.push(0,0,0,0,0,0,0);continue}
    const ctl=controller(d);let mv=0,ov=0,mc=0;
    for(const c of D.cards){const v=c.faceUp?votesOn(c):0;if(c.owner===p.idx){mv+=v;mc++}else ov+=v}
    myV+=mv;opV+=ov;
    s.push(power(d,p.idx)/10,Math.max(0,...opps.map(q=>power(d,q.idx)))/10,ctl===p.idx?1:0,ctl!=null&&ctl!==p.idx?1:0,mv/5,ov/5,mc/5)}
  s.push(myV/5,opV/5);
  const fc={};own.forEach(c=>(CARDS[c.id].factions||[]).forEach(f=>fc[f]=(fc[f]||0)+1));
  RL_FACS.forEach(f=>s.push((fc[f]||0)/Math.max(1,own.length)));
  return s;
}
const RL_SD=48,RL_AD=43;
const rlNum=v=>typeof v==='number'?v:(v!=null&&v!==''?2:0);
// card part (23)
function rlCardF(a,id,c,p){
  if(!id){for(let i=0;i<23;i++)a.push(0);return}
  const d=CARDS[id];const unit=d.atk!=null;
  a.push(1,unit?1:0,rlNum(d.atk)/5,(d.cost||0)/6,(d.pop||0)/5,((d.rule&&d.rule.votes)||d.votes||0)/3,d.act?1:0);
  RL_FACS.forEach(f=>a.push((d.factions||[]).includes(f)?1:0));
  const ip=c?inPlay(c):false;
  a.push(c?(c.owner===p.idx?1:-1):0,ip?1:0,c&&p.hand.includes(c)?1:0,ip?votesOn(c)/3:0,ip&&unit?atkOf(c)/5:0,ip&&staysEntrenched(c)?1:0,c&&c.faceUp?1:0);
}
// District part (8). `add` = Attack this option would add there.
function rlDistF(a,d,p,add){
  if(d==null||d<0||!G.districts[d]){for(let i=0;i<8;i++)a.push(0);return}
  const my=power(d,p.idx),op=Math.max(0,...G.players.filter(q=>q!==p).map(q=>power(d,q.idx))),ctl=controller(d);
  a.push(1,my/10,op/10,(my-op)/5,ctl===p.idx?1:0,ctl!=null&&ctl!==p.idx?1:0,canPlayHere(p,d)?1:0,(my+(add||0)-op)/5);
}
// flags (6) + decision type (6)
function rlOpt(type,p,{id=null,c=null,d=null,add=0,none=0,cls=0,yes=0,no=0,harm=0,optional=0}={}){
  const a=[];rlCardF(a,id,c,p);rlDistF(a,d,p,add);a.push(none,cls,yes,no,harm,optional);
  RL_TYPES.forEach(t=>a.push(t===type?1:0));return {id,a};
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
  n.IN=IN;return n;
}
function rlLogits(net,s,opts){
  const {S,A,H,H2,IN,W1,b1,W2,b2,w3,b3,ep}=net;
  const base=new Float32Array(H);for(let h=0;h<H;h++){let t=b1[h];const o=h*IN;for(let i=0;i<S;i++)t+=W1[o+i]*s[i];base[h]=t}
  const h1=new Float32Array(H),out=[];
  for(const op of opts){const a=op.a,k=op.id?(net.ix.get(op.id)||0):0;
    for(let h=0;h<H;h++){let t=base[h]+ep[k*H+h];const o=h*IN+S;for(let i=0;i<A;i++)if(a[i])t+=W1[o+i]*a[i];h1[h]=t>0?t:0}
    let z=b3;for(let j=0;j<H2;j++){let t=b2[j];const o=j*H;for(let h=0;h<H;h++)t+=W2[o+h]*h1[h];if(t>0)z+=w3[j]*t}
    out.push(z)}
  return out;
}
// Pick one option. While training (ai.rec) every choice is recorded for PPO.
function rlPick(p,type,opts){
  if(opts.length===1)return 0;
  let idx=opts.map((_,i)=>i);
  if(opts.length>RL_MAXOPT){const last=idx.pop();idx=shuffle(idx).slice(0,RL_MAXOPT-1);idx.push(last);opts=idx.map(i=>opts[i])}
  const ai=p.ai,net=ai.net||RL.net;const s=rlState(p);
  const z=rlLogits(net,s,opts);const T=ai.temp??0.3;
  let k;
  if(T<=0){k=0;z.forEach((v,i)=>{if(v>z[k])k=i})}
  else{const m=Math.max(...z);const e=z.map(v=>Math.exp((v-m)/T));const tot=e.reduce((a,b)=>a+b,0);let r=Math.random()*tot;k=e.length-1;for(let i=0;i<e.length;i++){r-=e[i];if(r<=0){k=i;break}}}
  if(ai.rec){const m=Math.max(...z);const lse=m+Math.log(z.reduce((t,v)=>t+Math.exp(v-m),0));
    ai.buf.push({s,o:opts.map(o=>[o.id?(net.ix.get(o.id)||0):0,o.a]),k,lp:z[k]-lse,t:RL_TYPES.indexOf(type)})}
  return idx[k];
}
const isRL=p=>!!(p&&p.ai&&p.ai.rl&&(p.ai.net||RL.net));

/* ---------- decisions ---------- */
async function rlLay(p){
  for(let guard=0;guard<20&&p.hand.length;guard++){
    const opts=[],acts=[];const clsOk=!G.ui.classifiedPlayed&&p.classified.length<2;
    for(const c of p.hand){const add=isUnit(c)?rlNum(def(c).atk):0;
      G.districts.forEach((_,d)=>{if(!canPlayHere(p,d))return;opts.push(rlOpt('lay',p,{id:c.id,c,d,add}));acts.push([c,d])});
      if(clsOk){opts.push(rlOpt('lay',p,{id:c.id,c,cls:1}));acts.push([c,'classified'])}}
    opts.push(rlOpt('lay',p,{none:1}));acts.push(null);
    const act=acts[rlPick(p,'lay',opts)];if(!act)break;
    G.ui.sel=act[0].uid;layTo(act[1]);if(p.hand.includes(act[0]))break;
    if(!G.sim)await new Promise(r=>setTimeout(r,180));
  }
}
function rlBuyFrom(p,idxs){
  const opts=idxs.map(i=>rlOpt('buy',p,{id:G.shop[i],add:(C(G.shop[i]).cost||0)/Math.max(1,p.money)}));
  opts.push(rlOpt('buy',p,{none:1}));const k=rlPick(p,'buy',opts);return k<idxs.length?idxs[k]:null;
}
function rlBuy(p){
  const idxs=[];G.shop.forEach((id,i)=>{if(C(id).cost<=p.money&&!(p._nbR===G.round&&(p._noBuy||[]).includes(id)))idxs.push(i)});
  return idxs.length?rlBuyFrom(p,idxs):null;
}
function rlPickCard(p,title,cards,optional,desc){
  const harm=desc&&desc.harm?1:0;
  const opts=cards.map(c=>rlOpt('target',p,{id:c.id,c,d:inPlay(c)?districtOf(c):null,harm,optional:optional?1:0}));
  if(optional)opts.push(rlOpt('target',p,{none:1,harm,optional:1}));
  const k=rlPick(p,'target',opts);return k<cards.length?cards[k]:null;
}
function rlPickDistrict(p,title,ds,desc){
  const harm=desc&&desc.harm?1:0;
  return ds[rlPick(p,'district',ds.map(d=>rlOpt('district',p,{d,harm})))];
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
  const _mk=makeAI;makeAI=function(level,w){if(level==='rl'){const a=_mk('hard');a.level='rl';a.rl=true;a.temp=0.3;if(!RL.net)a.rl=false;return a}return _mk(level,w)};
  if(typeof drawNames==='function'){const _dn=drawNames;drawNames=function(){_dn();if(!RL.net)return;
    document.querySelectorAll('select[id^="who"]').forEach(s=>{const o=document.createElement('option');o.value='rl';o.textContent='AI: RL (neural net)';s.insertBefore(o,s.querySelector('option[value="online"]'))})};
    try{if(document.querySelector('select[id^="who"]'))drawNames()}catch(e){}}
}
if(typeof RL_WEIGHTS!=='undefined')RL.net=rlLoad(RL_WEIGHTS);
if(RL.net&&typeof drawNames==='function')try{drawNames()}catch(e){}

/* ---------- training support (used by rl/rollout.cjs in a headless browser) ---------- */
function rlCardList(){return Object.keys(CARDS).filter(k=>k!=='card-back').sort()}
function rlAgent(net,temp,rec){const a=_rlHard();a.level='rl';a.rl=true;a.net=net;a.temp=temp;a.rec=rec;a.buf=[];return a}
function _rlHard(){return makeAI('hard')}
// Play `games` games and return the recorded decisions of every RL seat that has rec:true.
// mix: probabilities of opponent kinds {self, hard, medium, snap}; sizes: probabilities of 2/3/4 players.
async function rlRollout({games=32,mix={self:0.5,hard:0.35,medium:0.05,snap:0.1},sizes={2:0.7,3:0.15,4:0.15},temp=1,pool='auto'}={}){
  const net=RL.train,snap=RL.snap||net;
  const S=[],O=[],I=[],OF=[0],K=[],LP=[],R=[],T=[],GID=[];
  const st={games:0,wins:0,decided:0,vsHard:[0,0],rounds:0,hung:0,dec:0};
  const pickK=o=>{let r=Math.random();for(const [k,v] of Object.entries(o)){r-=v;if(r<=0)return k}return Object.keys(o)[0]};
  for(let g=0;g<games;g++){
    const n=+pickK(sizes),kind=pickK(mix);const me=Math.floor(Math.random()*n);
    const seats=Array.from({length:n},(_,i)=>i===me||kind==='self'?rlAgent(net,temp,true):kind==='snap'?rlAgent(snap,temp,false):makeAI(kind==='medium'?'medium':'hard'));
    const out=await simGame(seats,pool);st.games++;st.rounds+=G?G.round:0;if(out.hung)st.hung++;
    const VW=rlVW();
    out.players.forEach((pl,i)=>{const a=seats[i];if(!a.rec)return;
      const best=Math.max(...out.players.filter((_,j)=>j!==i).map(q=>q.vp));
      const shaped=Math.max(-1,Math.min(1,(pl.vp-best)/VW));
      const r=out.winner==null?0.5*shaped:(out.winner===i?1:-1)*0.75+0.25*shaped;
      if(i===me&&kind!=='self'){st.decided+=out.winner!=null?1:0;if(out.winner===i)st.wins++;if(kind==='hard'&&n===2){st.vsHard[1]++;if(out.winner===i)st.vsHard[0]++}}
      for(const d of a.buf){S.push(...d.s);K.push(d.k);LP.push(d.lp);R.push(r);T.push(d.t);GID.push(g*4+i);
        for(const [id,v] of d.o){I.push(id);O.push(...v)}OF.push(I.length)}
      st.dec+=a.buf.length;a.buf=[]});
  }
  const b64=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
  return {N:K.length,M:I.length,SD:RL_SD,AD:RL_AD,stats:st,
    S:b64(Float32Array.from(S)),O:b64(Float32Array.from(O)),I:b64(Int32Array.from(I)),OF:b64(Int32Array.from(OF)),
    K:b64(Int32Array.from(K)),LP:b64(Float32Array.from(LP)),R:b64(Float32Array.from(R)),T:b64(Int32Array.from(T)),GID:b64(Int32Array.from(GID))};
}
// Win rate of the training net (low temperature) against an AI level, 2 players, seats alternating.
async function rlEval(n=50,level='hard',temp=0.3,oppNet=null){let w=0,l=0,t=0;
  for(let g=0;g<n;g++){const me=g%2;const seats=[0,1].map(i=>i===me?rlAgent(RL.train,temp,false):oppNet?rlAgent(oppNet,temp,false):makeAI(level));
    const out=await simGame(seats,'auto');if(out.winner==null)t++;else if(out.winner===me)w++;else l++}
  return {w,l,t}}
