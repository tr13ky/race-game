#!/usr/bin/env node
// None / Cancel on EVERY ability with a target (data/rules.js and data/policies.js), plus stale "that card" / "if you did", Classified, triggers, the two-button prompt and online checks.
// Usage: node cardtests/fixes-e.cjs <codeDir>   (real prompts, like fixes-a.cjs; FIXDUMP=1 prints what the sweep saw)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixese-'));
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

// ---- the generic sweep (runs in the page) ----
// Choices that stay required (owner's rule): "card name|kind of ability" -> which of its target prompts have no None ('all' or a pattern on the prompt title).
const REQUIRED={
  'Baby Rattler|activate':'all','Voter ID|activate':'all','Info Radio Host|activate':'all',
  'Battle Droid|buyCost':'first','Antifa|activate':'all','Book Worm|entCost':'all','Resentment|replace':'all',
  'policy 4|policy':'all','policy 8|grant':'all','policy 27|policy':'all'
};
// Cards that change although every target choice was None: only steps that don't depend on a chosen target (top of a deck, a District, costs) and the popularity bonus those cause.
const INDEPENDENT={
  '5G Tower|activate':['money p0 +1'],'Ban Shrooms|activate':['Filler deck>classified'],'Silence|activate':['self play>purge'],
  'Private Island Manager|activate':['money p0 -1'],'Mafia for Hire|activate':['money p0 -1','corps'],'Music Cultists|activate':['pop p0 -5','atk'], // net popularity -5: +1 Attack
  'Adrenochrome|activate':['Filler deck>purge','atk'], // option 1 purges the top card (no choice), so "your units gain Attack" happens
  'Clockwork Elves|activate':['Filler deck>play','ctl','pop p0 +2'],'Rally|activate':['Filler deck>play','pop p0 -2'],'State-Assigned Body|activate':['Filler deck>play','pop p0 +1'],
  'Ex CEO|zone':['atk','votes','corps'],'Houthi Pirates|zone':['Filler deck>hand'],'Ghosts|zoneAct':['self purge>deck'],
  'Intern|zone':['money p0 +1'],'Operative Paperclip|zone':['pop p0 +3','votes'] // District B: gain 3 popularity, so the +3 bonus vote
};
function sweepInstall(){
  const E=window.E={};
  const ALL=['Progressive','Fascist','Foreigner','Corporate','Conspiracy','Citizen','Cabal','Parasite','Child'];
  const dummy=(o,fac=true)=>{const c=mk(slug('Voter'),o);c.faceUp=true;if(fac)c.extraFac=ALL.slice();c.__filler=true;return c};
  // a board with something of every kind to choose from
  E.board=()=>{
    H.reset();
    for(let d=0;d<3;d++){for(let o=0;o<2;o++){const c=dummy(o);c.votes=1;c.entX=1;G.districts[d].cards.push(c)}G.districts[d].corps.push({owner:0,val:1,used:false},{owner:1,val:1,used:false})}
    for(const p of G.players){for(const z of ['hand','discard','purged'])for(let i=0;i<2;i++)p[z].push(dummy(p.idx,z!=='hand'||i===0));p.classified.push(dummy(p.idx));if(p.idx===1)p.classified.push(dummy(1));for(let i=0;i<4;i++)p.deck.push(dummy(p.idx));p.money=20;p.pop=5}
    G.shop=[slug('Voter'),slug('Fast Food')];
  };
  E.snap=self=>{
    const o={},put=(c,z)=>{o[c.uid]={z,c,n:c===self?'self':c.__filler?'Filler':def(c).name,s:[c.owner,c.votes||0,c.vLost||0,c.atkMod||0,!!c.silenced,c.entX||0,!!c.keep,(c.extraFacTurn||[]).length,JSON.stringify(c.cants||{}),c.rev?1:0].join()}};
    G.districts.forEach((d,i)=>d.cards.forEach(c=>put(c,'play'+i)));
    for(const p of G.players)for(const [z,n] of [['hand','hand'],['deck','deck'],['discard','discard'],['purged','purge'],['classified','classified']])p[z].forEach(c=>put(c,n));
    return {o,corps:G.districts.map(d=>d.corps.map(k=>k.owner+':'+k.val).join()),p:G.players.map(p=>[p.money,p.pop,p.vp,!!p.skipDiscard,!!p.corpChoice]),shop:G.shop.join(),pres:G.president};
  };
  E.diff=(a,b)=>{
    const out=[],zn=z=>z.replace(/\d/,'');
    for(const u in a.o){const x=a.o[u],y=b.o[u];if(!y){out.push(x.n+' gone');continue}if(x.z!==y.z)out.push(`${x.n} ${zn(x.z)}>${zn(y.z)}`);
      if(x.s!==y.s){const A=x.s.split(','),B=y.s.split(',');['ctl','votes','votes','atk','silenced','entrench','keep','faction','cant','revealed'].forEach((k,i)=>{if(A[i]!==B[i]&&!(k==='revealed'&&x.z!==y.z))out.push(k)})}}
    for(const u in b.o)if(!a.o[u])out.push('new');
    if(a.corps.join('|')!==b.corps.join('|'))out.push('corps');
    a.p.forEach((q,i)=>['money','pop','vp','skip','corpChoice'].forEach((k,j)=>{const x=q[j],y=b.p[i][j];if(x!==y)out.push(typeof x==='number'?`${k} p${i} ${y>x?'+':''}${y-x}`:`${k} p${i}`)}));
    if(a.shop!==b.shop)out.push('shop');if(a.pres!==b.pres)out.push('president');
    return [...new Set(out)].sort();
  };
  const NOT_TARGET=/net popularity|which District|to which zone|choose one|which faction|card type|wager|Manipulate|name a card|which Activate|Activate it now|respond to|resources|do this by hand|choose a number|drawn a policy|draws a policy|\?\s*Pay it|Pay it\?|pay to keep|you may |Purge .* to Activate again/i;
  // Run one ability to the end, taking None wherever it is offered. Returns every target prompt seen.
  E.drive=async run=>{
    const seen=[];
    for(let i=0;i<40;i++){
      const p=await H.prompt(run);if(!p)return {seen};if(p.via==='stuck')return {seen,hang:true};
      if(p.via==='table'){
        if(p.kind==='yesno'){pickTarget(true);await H.answer(/./);continue}
        if(p.kind==='district'){pickTarget([...G.target.ok][0]);await new Promise(r=>setTimeout(r,30));continue}
        const t=G.target;if(/net popularity/.test(p.title)){pickTarget(findCard([...t.ok][0]));await new Promise(r=>setTimeout(r,30));continue}
        seen.push({title:p.title,none:!!t.optional,back:!!t.back,label:p.label,via:'table'});
        if(t.optional)pickTarget(null);
        else if(t.kind==='player')pickTarget(G.players[[...t.okP][0]]);
        else if(t.kind==='corp'||!t.ok.size){const k=Object.keys(t.okC)[0];pickTarget(t.corpVals?t.corpVals[t.okC[k]]:t.okC[k])}
        else pickTarget(findCard([...t.ok][0]));
        await new Promise(r=>setTimeout(r,30));continue}
      const bs=[...document.querySelectorAll('#modal .opts button')],txt=b=>b.textContent.trim();
      const none=bs.find(b=>/^(none|done picking)$/i.test(txt(b)));
      const target=!NOT_TARGET.test(p.title)&&!(bs.length===2&&txt(bs[0])==='Yes');
      if(target)seen.push({title:p.title,none:!!none,back:bs.some(b=>txt(b)==='Cancel'),label:p.label,via:'list'});
      const b=(target&&none)||bs.find(b=>!b.disabled&&txt(b)!=='Cancel');if(b)b.click();await new Promise(r=>setTimeout(r,30));
    }
    return {seen,hang:true};
  };
  // does this list of steps ever ask for a target?
  E.asks=steps=>stepsOf(steps).some(s=>resolveStep(s).some(r=>(r.tgt&&typeof r.tgt==='object'&&!r.mass&&String(r.tgt.zones)!=='top')||['destroyCorp','stealCorp','moveCorp','moveUnitOrCorp','buy','refresh'].includes(r.a)||r.multi||(r.from==='hand'&&!r.random)||(r.from==='shop'&&r.to==='play')||((r.who==='choose')&&!r.do)));
  // every ability (card, policy) with a target, as {key,name,kind,i,variant}
  E.list=()=>{
    const L=[];
    for(const [name,r] of Object.entries(DEFAULT_RULES)){
      (r.abilities||[]).forEach((ab,i)=>{
        const kind=ab.on==='persistent'?(ab.do&&ab.do.length?'grant':null):ab.on;if(!kind||!E.asks(ab.do))return;
        const opts=(ab.do||[]).find(s=>s.a==='chooseOne');
        for(let o=0;o<(opts?opts.options.length:1);o++)L.push({key:name+'|'+kind,name,kind,i,o,d:ab.do.some(s=>s.a==='byDistrict')?[0,1,2]:[0]});
      });
      if(r.entCost&&E.asks(r.entCost))L.push({key:name+'|entCost',name,kind:'entCost',d:[0]});
    }
    POLICY_DATA.forEach((pol,n)=>(pol.abilities||[]).forEach(ab=>{
      if(ab.on==='persistent'){if(ab.do&&E.asks(ab.do))L.push({key:`policy ${n+1}|grant`,name:'policy '+(n+1),kind:'polGrant',n:n+1,d:[0]});return}
      if(E.asks(ab.do))L.push({key:`policy ${n+1}|policy`,name:'policy '+(n+1),kind:'policy',n:n+1,on:ab.on,d:[0]})}));
    return L;
  };
  E.run=async(q,d,pop)=>{
    E.board();const p=G.players[0];if(pop!=null)p.pop=pop;
    let c=null,go;
    if(q.kind==='policy'){G.districts[0].cards[0].atkMod=9;H.policy(q.n,0);go=()=>runDistrictTrigger(0,q.on,p)}
    else if(q.kind==='polGrant'){H.policy(q.n,0);c=H.put('Pride Boys',0,0);go=()=>applyTool(c,'grant:0')}
    else{
      c=mk(slug(q.name),0);c.faceUp=true;const ab=q.kind==='entCost'?null:def(c).rule.abilities[q.i];
      const z=q.kind==='zoneAct'?(ab.zones||['discard'])[0]:q.kind==='zone'?((ab.to||[]).includes('play')?'play':(ab.to||[]).includes('discard')?'discard':'purge'):q.kind==='buyCost'||q.kind==='bought'?null:'play';
      if(z==='play')G.districts[d].cards.push(c);else if(z)p[z==='purge'?'purged':z].push(c);
      if(q.name==='Antifa')G.districts[d].cards.forEach(k=>{if(k.owner===1)k.atkMod=99}); // it only discards in a District I don't control
      const one=ab&&{...ab,if:undefined,must:undefined,do:ab.do.map(s=>s.a==='chooseOne'?{...s,options:[s.options[q.o]]}:s)};
      // one branch of "choose one" at a time
      if(q.kind==='activate'){go=()=>runAbility(c,one,p,d,{undo:undoPoint(p,c)})}
      else if(q.kind==='zoneAct')go=()=>runAbility(c,{...one,on:'activate'},p,-1,{undo:undoPoint(p,c)});
      else if(q.kind==='entCost')go=()=>entrenchCosts();
      else if(q.kind==='buyCost'){p.discard[0]=Object.assign(dummy(0),{extraFac:['Parasite']});go=()=>payBuyCost(p,c)}
      else if(q.kind==='grant'){const g=ab.gfac;const v=H.put('Pride Boys',0,d);v.extraFac=[g];if(q.name==='Deepfake')H.put('Fast Food',0,d); // a non-Parasite with an Activate to copy
        go=()=>applyTool(v,'grant:0');c=v}
      else if(q.kind==='replace'){const mine=G.districts[d].cards.find(k=>k.__filler&&k.owner===0);go=()=>{G.actor=1;return killOrPurge({p:G.players[1],card:mine,d,did:true},mine,'discard')}}
      else{const last=G.districts[d].cards.find(k=>k.__filler&&k.owner===1);
        go=()=>runAbility(c,one,p,z==='play'?d:-1,q.kind==='whenever'?{last,ev:{by:1,card:last,d}}:undefined)}
    }
    G.actor=null;const a=E.snap(c);const run=H.start(go);const r=await E.drive(run);
    return {...r,err:run.err,done:run.done,diff:E.diff(a,E.snap(c)),used:c?!!c.activated:null,log:G.log.slice(0,8)};
  };
}
async function sweep(args){
  const {REQUIRED,INDEPENDENT,dump}=args;const out=[],L=E.list(),bad=[];let prompts=0,nones=0;const seenKey={};
  for(const q of L)for(const d of q.d){
    const pops=q.name==='Mafia for Hire'?[5,-5]:[null];
    for(const pop of pops){
      const r=await E.run(q,d,pop);const id=q.key+(q.d.length>1?' D'+d:'')+(q.o?' opt'+q.o:'');
      if(dump)bad.push(['DUMP '+id,{seen:r.seen.map(s=>s.label),diff:r.diff,err:r.err,hang:r.hang},0]);
      if(r.err||r.hang||!r.done){bad.push([id+': finishes',r.err||'hang '+JSON.stringify(r.seen.slice(-2)),'done']);continue}
      prompts+=r.seen.length;seenKey[q.key]=(seenKey[q.key]||0)+r.seen.length;
      const req=REQUIRED[q.key];
      r.seen.forEach((s,i)=>{
        const want=!req||(req==='first'&&i>0);if(s.none!==want)bad.push([`${id}: None offered on "${s.title}"`,s.none,want]);if(s.none)nones++;
        const voluntary=['activate','zoneAct','grant','polGrant'].includes(q.kind);
        if(s.back&&(!voluntary||i>0))bad.push([`${id}: Cancel on "${s.title}" (prompt ${i+1})`,true,false]);
      });
      if(!req){const allow=INDEPENDENT[q.key]||[];const extra=r.diff.filter(x=>!allow.includes(x));if(extra.length)bad.push([id+': None leaves no effect',extra,[]])}
    }
  }
  // every ability with a target was really asked at least once
  for(const q of L)if(!seenKey[q.key])bad.push([q.key+': a prompt was seen',0,'>0']);
  for(const k in REQUIRED)if(!L.some(q=>q.key===k))bad.push([k+': listed as required exists',false,true]);
  return {bad,n:L.length,prompts,nones};
}
const S={};
// ---- scenarios: each returns a list of [what, got, want] ----
S['stale "that card": Alcohol with None activates, triggers and purges nothing']=async()=>{
  H.reset();const al=H.put('Alcohol'),v=H.put('Protestor'),out=[];
  const run=H.act(al);let p=await H.prompt(run);out.push(['prompt',p.label,'None+Cancel']);await H.answer(null);p=await H.prompt(run);
  out.push(['over',p,null],['nothing happened',[inPlay(v),v.atkMod,!!v.activated,G.players[0].purged.length],[true,0,false,0]],['used',H.used(al).activated,true]);return out};
S['stale: Crisis Actor, ICE, Anunnaki, Assassinate, Transition: None, then no follow-up prompt and no effect']=async()=>{
  const out=[];for(const [n,extra] of [['Crisis Actor'],['ICE'],['Anunnaki',1],['Assassinate'],['Transition',2]]){H.reset();const c=H.put(n),t=H.put('Voter',1);t.extraFac=['Conspiracy','Citizen'];if(extra===1)H.put('Voter');if(extra===2)H.zone('Voter',1,'discard');
    const run=H.act(c);let p=await H.prompt(run);out.push([n+': None offered',p&&/None/.test(p.label),true]);await H.answer(null);p=await H.prompt(run);
    out.push([n+': no second prompt',p&&p.title,null],[n+': target untouched',[inPlay(t),t.owner,t.entX||0,G.players[1].discard.length],[true,1,0,extra===2?1:0]],[n+': used',!!c.activated,true])}
  return out};
S['stale: Hyperstition None: no wager is asked, nothing paid']=async()=>{
  H.reset();const hy=H.put('Hyperstition'),out=[];G.shop=[slug('Voter')];G.players[0].pop=3;
  const run=H.act(hy);let p=await H.prompt(run);out.push(['two buttons',p.label,'None+Cancel']);await H.answer(null);p=await H.prompt(run);
  out.push(['no wager',p&&p.title,null],['unchanged',[G.shop.length,G.players[0].pop,!!hy.activated],[1,3,true]]);return out};
S['"if you did": Internet Forum Consultant second target None: vote placed, no draw, no skip']=async()=>{
  H.reset();const ifc=H.put('Internet Forum Consultant'),a=H.put('Voter'),b=H.put('Voter',1),out=[];H.zone('Voter',1,'deck');
  const run=H.act(ifc);await H.prompt(run);await H.answer(a);let p=await H.prompt(run);out.push(['second: None only',p.label,'None']);await H.answer(null);await H.prompt(run);
  out.push(['vote only',[a.votes,G.players[1].hand.length,!!G.players[1].skipDiscard,!!G.players[0].skipDiscard],[1,0,false,false]]);return out};
S['"if you did": AI and Brat: None on the discard gives nothing and asks nothing more']=async()=>{
  const out=[];for(const n of ['AI','Russian Bot','Rust Belt Worker']){H.reset();const c=H.put(n),o=H.put('Voter',1),h=H.zone('Voter',0,'hand');
    const run=H.act(c);let p=await H.prompt(run);out.push([n+': buttons',p.label,'None+Cancel']);await H.answer(null);p=await H.prompt(run);
    out.push([n+': nothing',[p&&p.title,G.players[0].money,o.votes,G.players[0].hand.length,!!c.activated],[null,0,0,1,true]])}
  return out};
S['independent steps still happen: 5G Tower $1, Terrorist still asks for the unit']=async()=>{
  H.reset();const g=H.put('5G Tower'),out=[];let run=H.act(g);await H.prompt(run);await H.answer(/Move target card/);await H.prompt(run);await H.answer(null);await H.prompt(run);
  out.push(['$1',G.players[0].money,1]);
  H.reset();const t=H.zone('Terrorist',0,'hand'),u=H.put('Voter',1);G.districts[0].corps.push({owner:1,val:1,used:false});
  run=H.start(()=>discardFromHand(t));let p=await H.prompt(run);out.push(['corp: None',p.label,'None']);await H.answer(null);p=await H.prompt(run);out.push(['unit: None',p&&p.label,'None']);await H.answer(u);await H.prompt(run);
  out.push(['corp stays, unit killed',[G.districts[0].corps.length,inPlay(u)],[1,false]]);return out};
S['double Activate: Private Island Manager, None then again; each time None+Cancel, each time paid']=async()=>{
  H.reset();const m=H.put('Private Island Manager'),v=H.put('Protestor',1),out=[];G.players[0].money=3;
  for(const k of [1,2]){const run=H.act(m);const p=await H.prompt(run);out.push([k+': buttons',p&&p.label,'None+Cancel']);await H.answer(null);await H.prompt(run)}
  out.push(['paid twice, nothing silenced, ready again',[G.players[0].money,!!v.silenced,!!m.activated],[1,false,false]]);
  const run=H.act(m);await H.prompt(run);await H.answer('cancel');await H.prompt(run);out.push(['third one cancelled: refunded',G.players[0].money,1]);return out};
S['Classified play: None only (nothing to take back)']=async()=>{
  H.reset();const al=H.zone('Alien',0,'classified'),h=H.zone('Voter',1,'discard'),out=[];
  const run=H.start(()=>playClassified(G.players[0],al,0));let p=await H.prompt(run);
  if(p&&/District/i.test(p.title)){await H.answer(0);p=await H.prompt(run)}
  out.push(['buttons',p&&p.label,'None']);await H.answer(null);await H.prompt(run);out.push(['played, nothing moved',[inPlay(al),G.players[1].discard.length],[true,1]]);return out};
S['trigger: Proletariat None does nothing']=async()=>{
  H.reset();const pro=H.zone('Proletariat',0,'hand'),u=H.put('Voter'),out=[];const run=H.start(()=>discardFromHand(pro));const p=await H.prompt(run);
  out.push(['None only',p.label,'None']);await H.answer(null);await H.prompt(run);out.push(['no vote',u.votes,0]);return out};
S['two buttons on the table: clicking None, clicking Cancel, Esc, right-click; None-only: Esc = None']=async()=>{
  const out=[],btns=()=>[...document.querySelectorAll('#tbanner button')],start=async()=>{H.reset();const c=H.put('Redact'),v=H.put('Voter',1);const run=H.act(c);await H.prompt(run);return {c,v,run}};
  const fin=async(what,s,used)=>{await new Promise(r=>setTimeout(r,60));out.push([what,[G.target==null,!!s.c.activated,inPlay(s.v)],[true,used,true]])};
  let s=await start();out.push(['buttons',btns().map(b=>b.textContent),['None','Cancel']]);btns()[0].click();await fin('click None: used',s,true);
  s=await start();btns()[1].click();await fin('click Cancel: taken back',s,false);
  s=await start();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await fin('Esc: Cancel',s,false);
  s=await start();document.body.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));await fin('right-click: Cancel',s,false);
  H.reset();H.put('Pride Boys');const u=H.put('Voter',1);const run=H.start(()=>cardsPhaseEnd());await H.prompt(run);out.push(['one button',btns().map(b=>b.textContent),['None']]);
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await new Promise(r=>setTimeout(r,60));out.push(['Esc on None-only answers None',[G.target==null,inPlay(u)],[true,true]]);return out};
S['list prompt: None and Cancel; Esc = Cancel, None-only list Esc = None']=async()=>{
  const out=[],esc=()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  H.reset();const al=H.put('Alien');H.zone('Voter',1,'discard');let run=H.act(al);let p=await H.prompt(run);out.push(['buttons',p.label,'None+Cancel']);esc();await H.prompt(run);out.push(['taken back',!!al.activated,false]);
  H.reset();const i=H.zone('Terrorist',0,'hand');H.zone('Voter',1,'discard');const e=H.zone('Education Camp',0,'hand');run=H.start(()=>discardFromHand(e));p=await H.prompt(run);out.push(['None only',p.label,'None']);esc();p=await H.prompt(run);out.push(['closed',p,null]);return out};
S['declined player / corporation / shop choices leave "did" false']=async()=>{
  const out=[];for(const [what,step] of [['money to a chosen player',{a:'money',n:3,who:'choose'}],['popularity',{a:'pop',n:3,who:'choose'}],['buy',{a:'buy'}],['refresh',{a:'refresh'}],['corporation',{a:'destroyCorp'}],['card type to a player',{a:'createCard',to:'discard',who:'choose'}]]){
    H.reset();const c=H.put('Voter');G.players[0].money=9;G.shop=[slug('Voter')];G.districts[0].corps.push({owner:1,val:1,used:false});H.zone('Protestor',0,'deck');
    const run=H.start(()=>runAbility(c,{on:'phaseEnd',quiet:true,do:[step,{a:'draw',n:1,who:'me',if:'did'}]},G.players[0]));const p=await H.prompt(run);out.push([what+': None',p&&p.label,'None']);await H.answer(null);await H.prompt(run);
    out.push([what+': nothing',[G.players[0].money,G.players[0].hand.length,G.players[1].pop,G.shop.length,G.districts[0].corps.length],[9,0,0,1,1]])}
  return out};
S['required: another player made to choose (discard by an opponent, copied Activate)']=async()=>{
  const out=[];H.reset();const c=H.put('Voter'),h=H.zone('Voter',1,'hand');let run=H.start(()=>runAbility(c,{on:'phaseEnd',quiet:true,do:[{a:'discardHand',n:1,who:'opponents'}]},G.players[0]));
  let p=await H.prompt(run);out.push(['no None',p&&p.label,null]);await H.answer(h);await H.prompt(run);
  H.reset();const ca=H.put('Crisis Actor'),r=H.put('Redact',1),v=H.put('Voter');r.extraFac=['Conspiracy'];run=H.act(ca);await H.prompt(run);await H.answer(r);p=await H.prompt(run);
  out.push(['copy by its controller: no None',p&&p.label,null]);await H.answer(v);await H.prompt(run);return out};
S['online host: None only where offered, Cancel only where offered']=async()=>{
  const out=[],mem={seat:0,tok:'t'};const send=v=>netHostActRun(mem,{fn:'pickTarget',args:[v]});
  const go=async(f)=>{H.reset();const run=f();await H.prompt(run);NET.role='host';NET.seatTok={0:'t'};return run};
  const open=()=>!!G.target;const off=async()=>{NET.role=null;await new Promise(r=>setTimeout(r,60))};
  let c,run=await go(()=>{c=H.put('Redact');H.put('Voter',1);return H.act(c)});
  send(null);await off();out.push(['None accepted',[open(),!!c.activated],[false,true]]);
  run=await go(()=>{c=H.put('Redact');H.put('Voter',1);return H.act(c)});send('__back');await off();out.push(['Cancel accepted',[open(),!!c.activated],[false,false]]);
  run=await go(()=>{const pr=H.zone('Proletariat',0,'hand');H.put('Voter');return H.start(()=>discardFromHand(pr))});send('__back');out.push(['None-only rejects Cancel',open(),true]);send(null);await off();out.push(['then None',open(),false]);
  run=await go(()=>{H.put('Voter');H.policy(8);const v=H.put('Pride Boys');G.ui={mode:'activate',p:0};return H.start(()=>applyTool(v,'grant:0'))});send(null);out.push(['required rejects None',open(),true]);send('__back');await off();out.push(['its Cancel is fine',open(),false]);
  run=await go(()=>{c=H.put('Baby Rattler');H.put('Voter',1);return H.act(c)});send(null);out.push(['each-player rejects None',open(),true]);send('__back');await off();out.push(['and rejects Cancel after the choice started',open(),!G.target||!G.target.back]);return out};
S['bots: never given Cancel; may take None; noNone keeps them to required']=async()=>{
  H.reset();const out=[],v=H.put('Voter');const me=G.players[0];me.ai=makeAI('hard');me.ai.eps=0;G.actor=0;
  let got=[];for(let i=0;i<20;i++){me.ai.eps=1;got.push(await choose('x',[{label:'a',value:1},{label:'None',value:null},{label:'Cancel',value:'__back'}],{ai:{kind:'x'}}))}
  out.push(['never Cancel',got.includes('__back'),false]);me.ai.eps=0;
  const run1=async()=>{const t=chooseCard('choose a target',c=>c===v,{optional:noneOK({p:me}),ai:{kind:'target',harm:1}});return await t};
  out.push(['may decline hurting its own card',await run1(),null]);me.ai.noNone=true;out.push(['noNone: takes it',(await run1())===v,true]);return out};
S['seat takeover of a required prompt that offers Cancel picks a card, not Cancel']=async()=>{
  H.reset();H.put('Voter');H.policy(8);const v=H.put('Pride Boys'),out=[];const run=H.start(()=>applyTool(v,'grant:0'));await H.prompt(run);G.players[0].ai=makeAI('medium');netResolveSeat(0);await new Promise(r=>setTimeout(r,1500));
  out.push(['resolved, not taken back',[G.target==null,!!v.grantUsed||!!v.activated],[true,true]]);return out};
S['per-player effects (forEach players, each:true, delegated, auction) with human seats leave nothing on the stack']=async()=>{
  const out=[],T=(zones,x={})=>({kind:'card',where:'any',owner:'any',...(zones?{zones}:{}),...x}),here={kind:'card',where:'here',owner:'any',quiet:true};
  const board=()=>{H.reset();const c=H.put('Voter');for(let o=0;o<2;o++){const v=H.put('Voter',o);v.votes=1;H.zone('Voter',o,'hand');H.zone('Voter',o,'hand');H.zone('Voter',o,'classified');H.zone('Voter',o,'deck');H.zone('Voter',o,'deck')}return c};
  const pol=re=>POLICY_DATA.findIndex(p=>re.test(p.text))+1;
  const ab=(c,steps)=>()=>runAbility(c,{on:'phaseEnd',quiet:true,do:steps},G.players[0]);
  const cases=[
    ['policy: least VP may give a card here Entrench 1',()=>{board();H.policy(pol(/least VP may choose a card here/),0);return ()=>runDistrictTrigger(0,'phaseEnd',G.players[0])}],
    ['policy: each player may swap a card here',()=>{board();H.policy(pol(/swap 1 of their cards here/),0);return ()=>runDistrictTrigger(0,'electionStart',G.players[0])}],
    ['forEach players',()=>ab(board(),[{a:'forEach',over:'players',who:'each',do:[{a:'modify',stat:'entX',n:1,tgt:here}]}])],
    ['each:true move',()=>ab(board(),[{a:'toZone',tgt:T(['classified']),zone:'purge',each:true}])],
    ['each:true remove a vote',()=>ab(board(),[{a:'removeVote',n:1,tgt:T(null,{quiet:true}),each:true}])],
    ['delegated: opponents discard',()=>ab(board(),[{a:'discardHand',n:1,who:'opponents'}])],
    ['delegated: each player purges from hand',()=>ab(board(),[{a:'purgeHand',n:1,who:'each'}])],
    ['auction winner does the steps',()=>{const c=board();return ()=>runAbility(c,{on:'phaseEnd',quiet:true,do:[{a:'auction',res:'pop',do:[{a:'modify',stat:'entX',n:1,tgt:here}]}]},G.players[0],undefined,{last:c})}]
  ];
  for(const [name,make] of cases){
    const go=make();let left=null,asked=0;const run=H.start(async()=>{await go();left=G.stack.length});
    for(let i=0;i<30&&!run.done;i++){
      const p=await H.prompt(run);if(!p)break;asked++;
      if(G.target){const t=G.target;pickTarget(t.kind==='yesno'?true:findCard([...t.ok][0]))}
      else{const b=[...document.querySelectorAll('#modal .opts button')].find(b=>!b.disabled&&!/^(none|cancel)$/i.test(b.textContent.trim()));if(b)b.click()}
      await new Promise(r=>setTimeout(r,30));
    }
    out.push([name+': ran with a prompt, stack empty at the end',[run.done,run.err,asked>0,left],[true,null,true,0]]);
  }
  return out};
(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  const open=async()=>{const page=await b.newPage();page.errs=[];page.on('pageerror',e=>page.errs.push(e.message));
    await page.goto('file://'+path.join(tmp,'p.html'));await page.waitForFunction(()=>typeof newGame==='function');await page.evaluate(`(${install})()`);return page};
  const report=(name,res,page)=>{const bad=res.filter(([,g,w])=>JSON.stringify(g)!==JSON.stringify(w));if(page.errs.length)bad.push(['page errors',page.errs[0],'none']);
    if(bad.length){fail++;console.log('FAIL',name,bad.map(([n,g,w])=>`\n     ${n}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`).join(''))}else{pass++;console.log('PASS',name)}};
  {const page=await open();let res;
    try{await page.evaluate(`(${sweepInstall})()`);const r=await page.evaluate(sweep,{REQUIRED,INDEPENDENT,dump:!!process.env.FIXDUMP});res=r.bad;console.log(`     sweep: ${r.n} abilities with a target, ${r.prompts} target prompts, ${r.nones} with None`)}
    catch(e){res=[['ran',e.message.slice(0,400),'ok']]}
    report('sweep: every ability with a target offers / withholds None by the rule, and None does nothing',res,page);await page.close()}
  for(const [name,fn] of Object.entries(S)){
    const page=await open();let res;
    try{res=await Promise.race([page.evaluate(`(${fn})()`),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),15000))])}
    catch(e){res=[['ran',process.env.FIXDEBUG?e.message:e.message.split('\n')[0],'ok']]}
    report(name,res,page);await page.close();
  }
  await b.close();fs.rmSync(tmp,{recursive:true,force:true});
  console.log(`fixes-e: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
