// ADAPTER: the ONLY place where the card tests touch engine/game internals by name.
// install() is stringified and run inside the game page; it defines window.A.
// If the refactor renames something, fix it here (look for the "INTERNAL" markers).
// Everything else (cases.cjs, run.cjs) talks only to A.runCase / A.listRuleCards.
//
// INTERNAL names used (all from the page's global scope):
//   state    : G (players[].{money,pop,vp,hand,deck,discard,purged,classified,skipDiscard}, districts[].{cards,corps,policy},
//              president, shop, over, phase, round), CARDS[id].{name,atk,pop,rule}, DEFAULT_RULES
//   helpers  : slug, mk, def, newGame, loop, districtOf, inPlay, atkOf, votesOn, staysEntrenched, factionsOf, controller,
//              isUnit, addPop, removeCard, resetCard, zoneMoved, purge, discardFromHand, toDiscardByEffect, onPlayed,
//              flushPending, applyTool (activate / granted / zoneAct), grantedActs, buyCard, playClassified,
//              cardsPhaseEnd, entrenchCosts, canOverthrow, wouldOverthrow, canRefreshShop (canBull in older builds), seesHidden, skipDiscardMod, forcedActivations, polOf, NO_POLICY, STARTER
//   prompts  : choose, chooseCard, chooseDistrict, choosePlayer, askText   (stubbed here, deterministic)
function install(){
  const A=window.A={};
  A.q=[];A.trace=[];A.misses=[];A.tags={};A.subject=null;
  const strip=s=>String(s==null?'':s).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
  const lbl=c=>c&&c.uid!=null?`${def(c).name}${c.owner!=null?'@'+c.owner:''}`:String(c);
  const tagOf=c=>{for(const k in A.tags)if(A.tags[k]===c)return k;return null};
  const nextPick=()=>A.q.length?A.q.shift():undefined;
  const miss=(kind,e,title)=>A.misses.push(`${kind}: scripted pick ${JSON.stringify(e)} matched nothing for "${strip(title).slice(0,90)}"`);
  const resolveCard=e=>{ // tag, card name, or card object
    if(e&&e.uid!=null)return e;
    if(typeof e==='string'){if(e==='S')return A.subject;return A.tags[e]||null}
    return null;
  };
  // ---------- deterministic prompt stubs ----------
  window.choose=function(title,options){
    const T=strip(title);
    return new Promise(res=>{
      let idx=-1,how='default';
      if(/respond to .* with a Classified/i.test(T)){idx=options.findIndex(o=>/pass/i.test(strip(o.label)));if(idx<0)idx=options.length-1;A.trace.push(`choose(auto-pass): ${T.slice(0,80)}`);return res(options[idx].value)}
      const e=nextPick();
      if(e!==undefined){
        if(e&&typeof e==='object'&&e.manip){window.__chooseText=JSON.stringify(e.manip);idx=options.findIndex(o=>o.value==='__manip');how='script'}   // Manipulate answer {discard:[i],keep:[i]} (R4)
        else if(typeof e==='number')idx=e;
        else if(typeof e==='function')idx=e(options.map(o=>strip(o.label)));
        else if(typeof e==='string'){
          const cd=resolveCard(e);
          if(cd)idx=options.findIndex(o=>o.value===cd);
          if(idx<0)idx=options.findIndex(o=>strip(o.label).toLowerCase().includes(e.toLowerCase()));
          if(idx<0)idx=options.findIndex(o=>o.value&&o.value.uid!=null&&def(o.value).name===e);
          if(idx<0)miss('choose',e,T);else how='script';
        }
      }
      if(idx<0||idx>=options.length){idx=options.findIndex(o=>o.primary&&!o.disabled);if(idx<0)idx=options.findIndex(o=>!o.disabled);if(idx<0)idx=0}
      A.trace.push(`choose[${how}]: ${T.slice(0,90)} {${options.map((o,i)=>(i===idx?'*':'')+strip(o.label).slice(0,40)).join(' | ')}}`);
      res(options[idx].value);
    });
  };
  window.chooseCard=async function(t,f,{classified=false,optional=false,cancel=false}={}){
    let cs=G.districts.flatMap(d=>d.cards);if(classified)G.players.forEach(p=>cs.push(...p.classified));
    {const hid=typeof noChoose==='function'?noChoose():(c=>{const d=districtOf(c);return d>=0&&typeof polOf==='function'&&polOf(d).untargetable});cs=cs.filter(c=>!hid(c))}cs=cs.filter(f);
    if(!cs.length){log('No valid target.');A.trace.push(`chooseCard: ${strip(t).slice(0,80)} -> (no valid target)`);return null}
    const e=nextPick();let r=null,how='default';
    if(e!==undefined){
      if(e==='cancel'&&cancel){A.trace.push(`chooseCard: ${strip(t).slice(0,80)} -> Cancel`);return '__back'}
      if(e==='none'||e===null){r=null;how='none'}
      else if(typeof e==='number'){r=cs[e]||null;how='script'}
      else{const cd=resolveCard(e);if(cd&&cs.includes(cd)){r=cd;how='script'}else{const byName=cs.find(c=>def(c).name===e);if(byName){r=byName;how='script'}else miss('chooseCard',e,t)}}
    }
    if(how==='default')r=cs[0];
    A.trace.push(`chooseCard[${how}]: ${strip(t).slice(0,80)} {${cs.map(c=>(tagOf(c)||lbl(c))).join(', ')}} -> ${r?(tagOf(r)||lbl(r)):'none'}`);
    return r;
  };
  window.chooseDistrict=function(t,f=()=>true){
    const ok=G.districts.map((_,i)=>i).filter(f);if(!ok.length){A.trace.push('chooseDistrict: none ok');return Promise.resolve(null)}
    const e=nextPick();let r=ok[0],how='default';
    if(e!==undefined){const n=typeof e==='number'?e:/^d\d$/.test(e)?+e[1]:-1;if(ok.includes(n)){r=n;how='script'}else miss('chooseDistrict',e,t)}
    A.trace.push(`chooseDistrict[${how}]: ${strip(t).slice(0,80)} {${ok.join(',')}} -> ${r}`);
    return Promise.resolve(r);
  };
  window.choosePlayer=async function(t,f=()=>true){
    const ps=G.players.filter(f);if(!ps.length)return null;
    const e=nextPick();let r=ps[0],how='default';
    if(e!==undefined){const q=e==='me'?G.players[0]:e==='opp'?G.players[1]:null;if(q&&ps.includes(q)){r=q;how='script'}else miss('choosePlayer',e,t)}
    A.trace.push(`choosePlayer[${how}]: ${strip(t).slice(0,80)} -> ${r.idx}`);return r;
  };
  window.askText=async function(p,title,ph){const e=nextPick();A.trace.push(`askText: ${strip(title).slice(0,60)} -> ${e}`);return e===undefined?'':String(e)};

  // ---------- setup ----------
  const POL={f:'None',none:true,text:'No policy yet.'};
  function mkCard(spec,defOwner,faceUp){
    const o=typeof spec==='string'?{c:spec}:{...spec};let name=o.c,owner=defOwner;
    if(name.startsWith('opp:')){owner=1;name=name.slice(4)}else if(name.startsWith('me:')){owner=0;name=name.slice(3)}
    if(o.o)owner=o.o==='opp'?1:0;
    const id=slug(name);if(!CARDS[id])throw new Error('unknown card '+name);
    const c=mk(id,owner);c.faceUp=o.fd?false:!!faceUp;
    A.count[name]=(A.count[name]||0)+1;const tag=o.tag||(A.count[name]===1?name:name+'#'+A.count[name]);A.tags[tag]=c;
    if(o.votes)c.votes=o.votes;if(o.atkMod)c.atkMod=o.atkMod;if(o.fac)c.extraFac=[...o.fac];if(o.entX)c.entX=o.entX;if(o.act)c.activated=true;if(o.sil)c.silenced=true;if(o.keep)c.keep=true;
    if(o.entX&&typeof applyEntrenchGrants==='function'){/* entX is set directly */}
    return c;
  }
  A.reset=function(S,subject){
    window.loop=async function(){};
    if(window.G)G.over=true;
    newGame(['Me','Opp'],false,{sim:true,pool:'all',ai:[]});
    A.q=[];A.trace=[];A.misses=[];A.tags={};A.count={};A.bought=null;
    G.over=false;G.pending=[];G.popQ=[];G.shop=[];G.shopDeck=[];G.shopDiscard=[];G.log=[];G.stack=[];G.limbo=[];
    G.round=S.round||3;G.phase=S.phase||'Activate';G.president=S.president==='opp'?1:0;if(S.vpWin)G.vpWin=S.vpWin;G.actor=null;G.noTgtUnits=false;
    G.districts.forEach((d,i)=>{d.cards=[];d.corps=[];d.slot=[];d.policy={...POL,...((S.policy||{})['d'+i]||{})}});
    G.players.forEach((p,i)=>{const s=S[i?'opp':'me']||{};
      p.hand=[];p.deck=[];p.discard=[];p.purged=[];p.classified=[];p.money=s.money||0;p.pop=s.pop||0;p.vp=s.vp||0;
      p.net=0;p.upHit=false;p.downHit=false;p.skipDiscard=false;p.vpStart=p.vp;p.popStart=p.pop;p.upop=p.pop;p.bank=0;p.bullRound=null;p.shopRefreshRound=null});
    // Cards are created in the key order of S, so tags (Name, Name#2, ...) follow the order written in the case.
    for(const k of Object.keys(S)){
      if(k==='me'||k==='opp'){const p=G.players[k==='opp'?1:0];const s=S[k];
        for(const z of ['hand','deck','discard','purged','classified']){const L=(s[z]||[]).map(x=>mkCard(x,p.idx,false));
          // deck is written top-first; the engine keeps the top at the END of the array
          p[z]=z==='deck'?L.reverse():L}
        // allow writing "purge" as an alias of "purged"
        if(s.purge)p.purged=s.purge.map(x=>mkCard(x,p.idx,false));
      }else if(/^d[0-2]$/.test(k)){const d=G.districts[+k[1]];S[k].forEach(x=>d.cards.push(mkCard(x,0,true)))}
    }
    for(const k of ['d0','d1','d2'])((S.corps||{})[k]||[]).forEach(([o,v])=>G.districts[+k[1]].corps.push({owner:o==='opp'?1:0,val:v||1,used:false}));
    G.shop=(S.shop||[]).map(n=>slug(n));G.shopDeck=(S.shopDeck||[]).map(n=>slug(n)).reverse();
    A.subject=A.tags[subject]||null;if(subject&&!A.subject)throw new Error('subject '+subject+' not in setup');
    if(A.subject)A.tags.S=A.subject;
  };
  // ---------- snapshot ----------
  A.snap=function(){
    const P=G.players,uid2tag=new Map();for(const k in A.tags)if(k!=='S')uid2tag.set(A.tags[k].uid,k);
    const seen=new Map(),nn={};
    const reg=(c,loc)=>{let t=uid2tag.get(c.uid);if(!t){const nm=def(c).name;nn[nm]=(nn[nm]||0)+1;t='new:'+nm+(nn[nm]>1?'#'+nn[nm]:'');uid2tag.set(c.uid,t)}seen.set(t,{c,loc})};
    G.districts.forEach((d,i)=>d.cards.forEach(c=>reg(c,'d'+i)));
    P.forEach((p,i)=>{const w=i?'opp':'me';for(const [z,n] of [['hand','hand'],['deck','deck'],['discard','discard'],['purged','purged'],['classified','classified']])p[z].forEach(c=>reg(c,w+'.'+n))});
    (G.limbo||[]).forEach(c=>reg(c,'limbo'));
    const cards={};
    for(const k in A.tags){if(k==='S')continue;if(!seen.has(k))cards[k]={loc:'gone'}}
    for(const [t,{c,loc}] of seen){const ip=inPlay(c);
      cards[t]={loc,ctl:c.owner?'opp':'me',atk:ip&&isUnit(c)?atkOf(c):null,votes:c.votes,votesOn:ip?votesOn(c):null,ent:ip?!!staysEntrenched(c):null,entX:c.entX||0,sil:!!c.silenced,act:!!c.activated,faceUp:!!c.faceUp,fac:ip?factionsOf(c):null,atkMod:c.atkMod||0}}
    const pl=P.map((p,i)=>{const w=i?'opp':'me',o={money:p.money,pop:p.pop,vp:p.vp,skipDiscard:!!p.skipDiscard};
      for(const [z,n] of [['hand','hand'],['deck','deck'],['discard','discard'],['purged','purged'],['classified','classified']]){const L=p[z].map(c=>uid2tag.get(c.uid));o[n]=n==='deck'?L.slice().reverse():L}
      return o});
    const dist=G.districts.map((d,i)=>{let ctl=null;try{const k=controller(i);ctl=k==null?null:k?'opp':'me'}catch(e){}
      return {cards:d.cards.map(c=>uid2tag.get(c.uid)),corps:d.corps.map(k=>({o:k.owner?'opp':'me',v:k.val})),ctl}});
    return {p0:pl[0],p1:pl[1],me:pl[0],opp:pl[1],d0:dist[0],d1:dist[1],d2:dist[2],cards,shop:G.shop.map(id=>CARDS[id]?CARDS[id].name:id),
      over:!!G.over,bought:A.bought,president:G.president?'opp':'me',noTgtUnits:!!G.noTgtUnits,log:G.log.slice(0,25)};
  };
  // ---------- steps (behaviour-level actions) ----------
  const T=t=>{const c=resolveCard(t);if(!c)throw new Error('no such tag '+t);return c};
  const sideIdx=s=>s==='opp'?1:s==='me'?0:+s;
  const ui=(c,by)=>{G.ui={mode:'activate',p:by!=null?sideIdx(by):c.owner};G.phase='Activate'};
  A.step=async function(s){
    const [op,a,b,c3]=s;const opts=s.find(x=>x&&typeof x==='object'&&!Array.isArray(x))||{};
    switch(op){
      case 'act':{ // ['act', abilityIndexAmongActivates=0, tag='S', {by:'opp'}] -- the real UI path: applyTool(card,'act') (fires "activated")
        const c=T(b||'S');ui(c,opts.by);c.__actPick=a||0;await applyTool(c,'act');break}
      case 'grant':{ // ['grant', tag, 'SourceCardName'] -- use an Activate granted by another card (Dove, Student Activist, ...)
        const c=T(a);ui(c,opts.by);const L=grantedActs(factionsOf(c),c);const i=L.findIndex(g=>def(g[0]).name===b);if(i<0)throw new Error('no granted act from '+b);await applyTool(c,'grant:'+i);break}
      case 'zact':{const c=T(a);ui(c,opts.by);await applyTool(c,'zact:'+(b||0));break}
      case 'pe':await cardsPhaseEnd();break; // all Phase End abilities of all cards, president order
      case 'entCosts':await entrenchCosts();break;
      case 'play':{ // ['play', tag, district] -- put a card face up into a District as in the Reveal step (no popularity change) and run on-enter/played triggers
        const c=T(a);const d=b;if(zoneKey&&zoneKey(c))removeCard(c);c.faceUp=true;G.districts[d].cards.push(c);c.fresh=false;G.phase='Reveal';onPlayed(c,d);await flushPending();G.phase='Activate';break}
      case 'playClassified':{const c=T(a);await playClassified(G.players[c.owner],c);break}
      case 'kill':{const c=T(a);G.actor=sideIdx(opts.by||'me');await toDiscardByEffect(c,true);break}
      case 'discardEffect':{const c=T(a);G.actor=sideIdx(opts.by||'me');if(inPlay(c))await toDiscardByEffect(c,false);else{removeCard(c);resetCard(c);G.players[c.owner].discard.push(c);zoneMoved(c,'discard')}break}
      case 'discardHand':{const c=T(a);await discardFromHand(c);break}
      case 'purge':{const c=T(a);G.actor=sideIdx(opts.by||'me');purge(c);break}
      case 'moveTo':{const c=T(a);const z={hand:'hand',top:'deck',deck:'deck',discard:'discard',purge:'purged',classified:'classified'}[b];removeCard(c);resetCard(c);G.players[c.owner][z].push(c);zoneMoved(c,b==='deck'?'top':b);break}
      case 'buy':{ // ['buy', 'Card Name', {by:'opp'}] -- real shop buy flow incl. buy cost / buy box / "whenever you buy"
        const p=G.players[sideIdx(opts.by||'me')];G.shop.unshift(slug(a));const price=CARDS[slug(a)].cost||0;p.money+=opts.fund?price:0;
        G.phase='Buy';const idx=G.shop.indexOf(slug(a));const ok=await buyCard(p,idx);A.bought=ok;
        const bc=[...p.discard,...p.deck,...p.hand].find(c=>c.id===slug(a)&&!uid2tagHas(c));if(bc)A.tags['bought']=bc;break}
      case 'set':{const [who,k]=a.split('.');G.players[who==='opp'?1:0][k]=b;break}
      case 'addPop':{addPop(G.players[sideIdx(a)],b);await flushPending();break}
      case 'phase':G.phase=a;break;
      case 'forced':await forcedActivations(G.players[sideIdx(a||'me')]);break; // "you must Activate" cards (Auto Gecko)
      case 'snapctl':snapControl();break;   // R14
      case 'reveal':{G.phase='Reveal';revealAll();await flushPending();G.phase='Activate';break}   // flip ALL face-down cards, then fire the played triggers (R8)
      case 'cleanup':{G.phase='Clean up';await cleanUpPlay();await flushPending();G.phase='Activate';break}   // Clean up for the cards in play (R9)
      case 'phaseEndAll':{G.phase='Phase end';await cardsPhaseEnd();await policyPhaseEnd();await flushPending();break}
      case 'election':{ // the Election with scripted votes: players commit all their votes to themselves (opts.votes: {me:n,opp:n} overrides), no local-election spending unless the engine asks
        const sv=window.step;window.step=(mode,p,extra)=>Promise.resolve(mode==='vote'?{cand:p.idx,amt:extra.fist,locs:[],store:extra.store||0,plan:[]}:null);
        G.phase='Phase end';try{await election()}finally{window.step=sv}break}
      case 'aprobe':{A.probes=A.probes||{};A.probes[a]=await (new Function('G','A','me','opp','return (async()=>{'+b+'})()'))(G,A,G.players[0],G.players[1]);break}   // like probe, but the body is async (can await engine functions)
      case 'probe':{A.probes=A.probes||{};A.probes[a]=(new Function('G','A','me','opp','return ('+b+')'))(G,A,G.players[0],G.players[1]);break}
      default:throw new Error('unknown step '+op);
    }
    await flushPending();
  };
  const uid2tagHas=c=>Object.values(A.tags).includes(c);
  A.runCase=async function(c){
    let err=null,timeout=false;
    try{A.reset(c.setup||{},c.subject||null);}catch(e){return {err:'setup: '+String(e&&e.stack||e).split('\n').slice(0,3).join(' | ')}}
    A.q=[...(c.picks||[])];A.probes={};
    // phase 2: cards set up in play have already made the choices they make as they enter play (their 'put into play' abilities that only choose, e.g. a card type)
    try{for(const k in A.tags){const cd=A.tags[k];if(cd&&cd.uid!=null&&inPlay(cd))for(const ab of (def(cd).rule.abilities||[]).filter(a=>a.on==='zone'&&(a.to||[]).includes('play')&&(a.do||[]).length&&a.do.every(s=>s.a==='choose')))await runAbility(cd,ab)}}catch(e){return {err:'entry choices: '+String(e&&e.stack||e).split('\n').slice(0,3).join(' | ')}}
    const before=A.snap();
    const run=(async()=>{try{for(const s of c.run||[])await A.step(s)}catch(e){err=String(e&&e.stack||e).split('\n').slice(0,3).join(' | ')}})();
    await Promise.race([run,new Promise(r=>setTimeout(()=>{timeout=true;r()},4000))]);
    const after=A.snap();after.probe=A.probes;
    G.over=true;
    return {before,after,err,timeout,trace:A.trace.slice(),misses:A.misses.slice(),leftover:A.q.length};
  };
  // cards that have rules: used for coverage accounting
  A.listRuleCards=function(){
    return Object.keys(DEFAULT_RULES).filter(n=>{const r=DEFAULT_RULES[n]||{};return (r.abilities&&r.abilities.length)||r.votes||r.entrenched||r.entX||r.atkPlus}).sort();
  };
  A.canOverthrow=p=>canOverthrow(p);            // Phase End Police
  A.canBull=p=>{G.ui={mode:'buy',p:p.idx};return !!(typeof canRefreshShop==='function'?canRefreshShop(p):canBull(p))}; // Bull: once per turn refresh shop slots when you would buy
  A.sees=pi=>seesHidden(pi);                    // Seeing Stone
  A.skipsDiscard=p=>!!(p.skipDiscard||skipDiscardMod(p)); // "you may skip discarding next Clean up" (Post Birth Abortion)
  A.ruleInfo=function(n){const r=DEFAULT_RULES[n]||{};return {abilities:(r.abilities||[]).map(a=>a.on),manual:JSON.stringify(r).includes('"manual"')||(r.abilities||[]).some(a=>a.on==='note')}};
}
module.exports={install,src:`(${install})()`};
