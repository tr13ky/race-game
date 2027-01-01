#!/usr/bin/env node
// A corporation counts as the type of its District's policy, so it gets what cards grant to that type (Dove, Student Activist, Post Birth Abortion).
// Also: its Activate is an activation of that type (Q, Lizard, Israel), and Q with cards played by other cards.
// Usage: node cardtests/fixes-i.cjs <codeDir>   (real prompts, like fixes-e.cjs; FIXI=text runs only the cases whose name contains it)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixesi-'));
for(const f of ['core.js','engine.js','ai.js','net.js','rl.js','ismcts.js'])fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
fs.cpSync(path.join(dir,'data'),path.join(tmp,'data'),{recursive:true});
fs.writeFileSync(path.join(tmp,'p.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(dir,d)))fs.symlinkSync(path.join(dir,d),path.join(tmp,d),'junction');

// ---- in-page helpers ----
function install(){
  const H=window.H={};
  const sleep=H.sleep=ms=>new Promise(r=>setTimeout(r,ms));
  H.reset=(n=2,ai=[])=>{
    window.loop=async()=>{};window.clsAutoPass=()=>false;if(window.G)G.over=true;
    const m=document.getElementById('modal');m.hidden=true;m.innerHTML='';
    newGame(['A','B','C','D'].slice(0,n),false,{pool:'all',ai});document.querySelector('#game').hidden=false;
    G.round=3;G.phase='Activate';G.president=0;G.viewer=0;G.seat=0;G.actor=null;G.ui={mode:'activate',p:0};G.pending=[];G.popQ=[];G.stack=[];G.log=[];G.xUsed={};
    G.districts.forEach(d=>{d.cards=[];d.corps=[];d.slot=[];d.policy={...NO_POLICY}});
    G.players.forEach(p=>{p.hand=[];p.deck=[];p.discard=[];p.purged=[];p.classified=[];p.money=0;p.pop=0;p.net=0;p.popStart=0;p.upop=0;p.upHit=false;p.downHit=false;p.vp=0;p.vpStart=0});
  };
  H.put=(name,o=0,d=0)=>{const c=mk(slug(name),o);c.faceUp=true;G.districts[d].cards.push(c);return c};
  H.zone=(name,o,z)=>{const c=mk(slug(name),o);G.players[o][z].push(c);return c};
  H.policy=(re,d=0)=>{G.districts[d].policy=polInst(POLICY_DATA.find(p=>re.test(p.text)));return polSrc(G.districts[d])};
  H.open=()=>{if(G.target){const t=G.target;return {t:'target',kind:t.kind,title:t.title,actor:G.actor}}
    const m=document.getElementById('modal');if(!m.hidden)return {t:'modal',title:m.querySelector('h3').textContent,buttons:[...m.querySelectorAll('.opts button')].map(b=>b.textContent.trim()),actor:G.actor};return null};
  // Run fn (then flush the queued triggers). ans(prompt) returns the answer: a button regex, a card, a District number, true or null (None).
  H.run=async(fn,ans)=>{
    const out={seen:[],err:null,done:false};
    const p=(async()=>{try{await fn();await flushPending()}catch(e){out.err=String(e&&e.stack||e)}out.done=true})();
    for(let i=0;i<400&&!out.done;i++){
      const q=H.open();if(!q){await sleep(10);continue}
      out.seen.push(q.title.replace(/\s+/g,' '));
      const v=ans?ans(q):undefined;
      if(v===undefined){out.err='unanswered prompt: '+q.title+' '+(q.buttons||[]).join('/');break}
      if(q.t==='target'){if(v&&v.D!=null)pickTarget(v.D);else pickTarget(v)}
      else{const bs=[...document.querySelectorAll('#modal .opts button')];
        const b=v===null?bs.find(x=>/^(none|no|not now|pass|done picking)$/i.test(x.textContent.trim())):v===true?bs.find(x=>/^yes/i.test(x.textContent.trim())):v instanceof RegExp?bs.find(x=>v.test(x.textContent)):bs.find(x=>x.textContent.includes(def(v).name));
        if(!b){out.err='no button for '+v+' in '+q.buttons.join('/');break}b.click()}
      await sleep(10);
    }
    if(!out.done&&!out.err)out.err='did not finish';
    return out;
  };
  H.act=c=>()=>{G.ui={mode:'activate',p:c.owner};return applyTool(c,'act')};
  H.logged=re=>G.log.some(l=>re.test(l));
  H.asked=(r,re)=>r.seen.filter(s=>re.test(s)).length;
}
const S={}; // name -> async function (in the page) returning [[label, got, want]]
// corpClick as the table calls it: two arguments, no menu flag
const CLICK=`const blue=(d=0)=>H.policy(/Progressive units played here/,d);const corp=(o=0,d=0)=>{const k={kind:'corp',owner:o,val:1,used:false};G.districts[d].corps.push(k);return k};
  const click=(ans,d=0,i=0)=>H.run(async()=>{corpClick(d,i);for(let n=0;n<300&&(G.busy||G.target||!document.getElementById('modal').hidden);n++)await H.sleep(10)},ans);
  const menu=q=>q.t==='modal'&&/^Corporation in /.test(q.title);const opts=(r,q)=>q.buttons.filter(b=>b!=='Close').length;
  const pick=(re,seen)=>q=>{if(menu(q)){if(seen)seen.push(...q.buttons);return re}if(/which player/.test(q.title))return G.players[0];if(q.t==='target')return G.__pick||findCard([...G.target.ok][0])};
  const first=q=>q.t==='target'?findCard([...G.target.ok][0]):undefined;`;
const F=body=>new Function(`return async()=>{${CLICK}const out=[];${body};return out}`)();
const deck=`G.players[0].deck=[mk(slug('Voter'),0),mk(slug('Voter'),0),mk(slug('Voter'),0)];`;

S['Dove: a corporation in a Progressive District is offered the granted draw']=F(`
  H.reset();blue();${deck}H.put('Dove',1,1);const k=corp(),seen=[];
  const r=await click(pick(/Dove grants/,seen));
  out.push(['no error',r.err,null],['both offered',[seen.some(b=>/^Activate: gain/.test(b)),seen.some(b=>/Dove grants/.test(b))],[true,true]],['drew',G.players[0].hand.length,1],['no resource too',G.players[0].pop,0],['used',k.used,true]);
  const r2=await click(()=>undefined);out.push(['once a turn',[r2.seen.length,G.players[0].hand.length,G.players[0].pop],[0,1,0]])`);
S['Dove: the corporation keeps its own resource Activate']=F(`
  H.reset();blue();${deck}H.put('Dove',0,1);const k=corp();
  const r=await click(pick(/^Activate: gain/));
  out.push(['no error',r.err,null],['pop',G.players[0].pop,2],['no card',G.players[0].hand.length,0],['used',k.used,true])`);
S['Student Activist: granted popularity on a corporation']=F(`
  H.reset();blue();H.put('Student Activist',1,2);const k=corp(),seen=[];
  const r=await click(pick(/Student Activist grants/,seen));
  out.push(['no error',r.err,null],['offered',seen.some(b=>/Student Activist grants/.test(b)),true],['pop',G.players[0].pop,2],['used',k.used,true],['logged',H.logged(/granted Activate on a corporation/),true])`);
S['two Progressive lords: Post Birth Abortion and Dove are both listed']=F(`
  H.reset();blue();${deck}H.put('Dove',0,1);H.put('Post Birth Abortion',0,1);const v=H.zone('Voter',0,'discard');G.__pick=v;const k=corp(),seen=[];
  const r=await click(pick(/Post Birth Abortion grants/,seen));
  out.push(['no error',r.err,null],['listed',[seen.some(b=>/Dove grants/.test(b)),seen.some(b=>/Post Birth Abortion grants/.test(b))],[true,true]],['purged',G.players[0].purged.includes(v),true],['drew',G.players[0].hand.length,1],['used',k.used,true])`);
S['another faction: a corporation outside a Progressive District gets nothing']=F(`
  H.reset();H.policy(/Classified cards played here/,0);H.put('Dove',0,1);H.put('Student Activist',0,1);const k=corp(),k2=corp(0,2);
  const r=await click(first);out.push(['Conspiracy: straight to the resource',[r.err,r.seen.filter(s=>/^Corporation in/.test(s)).length,k.used],[null,0,true]]);
  const r2=await click(()=>undefined,2);out.push(['no policy: no menu',[r2.err,r2.seen.length,k2.used,G.players[0].pop],[null,0,true,0]])`);
S['the type follows the current policy, both ways']=F(`
  H.reset();blue();H.put('Student Activist',0,1);const k=corp();
  out.push(['Progressive',grantedActs([G.districts[0].policy.f]).length,1]);
  H.policy(/Classified cards played here/,0);const r=await click(first);out.push(['changed away: no menu',[r.err,r.seen.filter(s=>/^Corporation in/.test(s)).length,k.used],[null,0,true]]);
  k.used=false;blue();const r2=await click(pick(/Student Activist grants/));out.push(['changed back: offered',[r2.err,G.players[0].pop,k.used,H.logged(/granted Activate/)],[null,2,true,true]])`);
S['UFC Announcer: your own corporation in a Conspiracy District is a Conspiracy you control']=F(`
  const go=async(policy,owner)=>{H.reset();policy();const u=H.put('UFC Announcer',0,0);corp(owner);const r=await H.run(H.act(u),()=>undefined);return [r.err,G.districts[0].corps.length]};
  const purple=()=>H.policy(/Classified cards played here/,0);
  out.push(['yours, purple: creates one',await go(purple,0),[null,2]],["opponent's",await go(purple,1),[null,1]],['blue District',await go(()=>blue(),0),[null,1]])`);
S['bots take the granted draw on a corporation, and keep the resource otherwise']=F(`
  H.reset();G.players[1].ai=makeAI('hard');blue();H.put('Dove',0,1);G.players[1].deck=[mk(slug('Voter'),1)];const k=corp(1);G.ui={mode:'activate',p:1};
  let r=await H.run(()=>aiActivate(G.players[1]),()=>undefined);out.push(['no error',r.err,null],['drew',G.players[1].hand.length,1],['used',k.used,true]);
  H.reset();G.players[1].ai=makeAI('hard');blue();H.put('Student Activist',0,1);const k2=corp(1);G.ui={mode:'activate',p:1};
  r=await H.run(()=>aiActivate(G.players[1]),()=>undefined);out.push(['resource',[r.err,G.players[1].pop,k2.used],[null,2,true]])`);
S['online: the guest messages drive it, and the guest is asked which Activate']=F(`
  H.reset();blue();${deck}H.put('Dove',0,1);G.players[1].deck=[mk(slug('Voter'),1)];const k=corp(1);G.ui={mode:'activate',p:1};
  const ask=netAsk,asked=[],guest={seat:1,tok:'t'};netAsk=async(p,title)=>{asked.push([p.idx,/^Corporation in/.test(title)]);return 'grant:0'};
  NET.role='host';NET.seat=0;NET.seatTok={1:'t'};
  try{netHostActRun(guest,{t:'act',fn:'corpClick',args:[0,0,false]});for(let n=0;n<300&&G.busy;n++){if(G.target)netHostActRun(guest,{t:'act',fn:'tgtPlayer',args:[1]});await H.sleep(10)}}finally{netAsk=ask;NET.role=null;NET.seatTok={}}
  out.push(['asked the guest',asked,[[1,true]]],['used',k.used,true],['the guest drew',G.players[1].hand.length,1])`);

// ---- Q and cards played by other cards' effects ----
const QH=`const qn=()=>G.log.filter(l=>/^Q triggers/.test(l)).length;
  const Q=(o=0,d=1)=>H.put('Q',o,d);const deckTop=(name,o=0)=>H.zone(name,o,'deck');
  // answers: want = the card to pick, d = the District, win = the seat that wins the auction, now = the button for "Activate it now?"
  const A=o=>q=>{if(/wager/.test(q.title))return G.actor===(o.win||0)?/^\\s*1\\s*$/:/^\\s*0\\s*$/;
    if(/Activate it now/.test(q.title))return o.now||/Activate/;
    if(q.t==='target'){if(q.kind==='district'||/District/i.test(q.title)&&!/card|unit/i.test(q.title))return {D:o.d};const ok=[...G.target.ok];if(o.want&&ok.includes(o.want.uid)){const w=o.want;o.want=null;return w}return ok.length?findCard(ok[0]):null}
    if(/District/.test(q.title))return new RegExp(G.districts[o.d].name);
    if(/type/i.test(q.title))return /Conspiracy/;if(/which card from the shop/.test(q.title))return /Paperclip/;if(q.t==='modal'&&/which card/.test(q.title)&&o.want){const w=o.want;o.want=null;return w}
    return o.other?o.other(q):null};
  const hyper=async(card,o,seat=0,hd=0)=>{const h=H.put('Hyperstition',seat,hd);return H.run(H.act(h),A({...o,want:card}))};`;
const QF=body=>new Function(`return async()=>{${QH}const out=[];${body};return out}`)();
const lay=async(name,d,o=0)=>0;
S['Q: a Conspiracy without an entry Activate, played by Hyperstition (plain, declined, activated)']=QF(`
  const go=async(name,now)=>{H.reset();Q();const c=H.zone(name,0,'discard');const r=await hyper(c,{d:1,now});return [r.err,districtOf(c),qn()]};
  out.push(['Lizard: no Activate',await go('Lizard'),[null,1,0]]);
  out.push(['Anunnaki: Not now',await go('Anunnaki',/Not now/),[null,1,0]]);
  out.push(['Anunnaki: activated as played',await go('Anunnaki',/^Activate/),[null,1,1]])`);
S['Q: Operative Paperclip played by Hyperstition, into Q\'s District and another']=QF(`
  const go=async d=>{H.reset();Q();const c=H.zone('Operative Paperclip',0,'discard');const r=await hyper(c,{d});return [r.err,districtOf(c),c.acts,qn()]};
  out.push(['Q District',await go(1),[null,1,1,1]]);out.push(['another District',await go(2),[null,2,1,0]])`);
S['Q: the same two played from hand']=QF(`
  const go=async(name,d)=>{H.reset();Q();const c=mk(slug(name),0);c.faceUp=false;c.__from='hand';G.districts[d].cards.push(c);const r=await H.run(async()=>revealAll(),A({d}));return [r.err,qn()]};
  out.push(['Lizard into Q',await go('Lizard',1),[null,0]],['Paperclip into Q',await go('Operative Paperclip',1),[null,1]],['Paperclip elsewhere',await go('Operative Paperclip',2),[null,0]])`);
S['Q: Hyperstition activated in Q\'s District']=QF(`
  H.reset();Q();const c=H.zone('Voter',0,'discard');const r=await hyper(c,{d:2},0,1);out.push(['once',[r.err,qn()],[null,1]])`);
S['Q: Hyperstition won by the opponent, each player holding a Q']=QF(`
  H.reset();const q0=Q(0,1),q1=Q(1,1);const c=H.zone('Operative Paperclip',0,'discard');const r=await hyper(c,{d:1,win:1});
  out.push(['in Q District',[r.err,c.owner,districtOf(c),qn()],[null,1,1,2]]);
  H.reset();Q(0,1);Q(1,2);const c2=H.zone('Operative Paperclip',0,'discard');const r2=await hyper(c2,{d:2,win:1});out.push(['only the Q in that District',[r2.err,c2.owner,qn()],[null,1,1]])`);
const EFF=[ // name, how the Paperclip gets played
  ['Transition',"const c=H.zone('Operative Paperclip',1,'discard');const s=H.put('Transition',0,0);","H.act(s)"],
  ['Clockwork Elves (top of deck)',"const c=deckTop('Operative Paperclip');const s=H.put('Clockwork Elves',0,0);","H.act(s)"],
  ['Clockwork Elves (from hand)',"const c=H.zone('Operative Paperclip',0,'hand');const s=H.put('Clockwork Elves',0,0);","H.act(s)"],
  ['Rally',"const c=deckTop('Operative Paperclip');const s=H.put('Rally',0,0);G.players[0].pop=5;","H.act(s)"],
  ['State-Assigned Body',"const c=deckTop('Operative Paperclip');const s=H.put('State-Assigned Body',0,0);","H.act(s)"],
  ['Cartel',"const c=H.zone('Operative Paperclip',0,'discard');const s=H.put('Cartel',0,0);","H.act(s)"],
  ['GOD',"const c=H.zone('Operative Paperclip',0,'purged');const s=H.put('GOD',0,0);","H.act(s)"],
  ['Moon',"const c=H.zone('Operative Paperclip',0,'hand');const s=H.put('Moon',0,0);","async()=>{c.__x=1;s.__actPick=1;await H.act(s)()}"],
  ['Wiki Leaks',"const c=H.zone('Operative Paperclip',0,'hand');const s=H.put('Wiki Leaks',0,0);","H.act(s)"],
  ['T.A.R.O.T. W.I.T.C.H.',"const c=deckTop('Operative Paperclip');const s=H.put('T.A.R.O.T. W.I.T.C.H.',0,0);","H.act(s)"],
  ['Exorcist (Phase End, here = Q)',"const c=H.zone('Operative Paperclip',0,'purged');const s=H.put('Exorcist',0,1);","async()=>{await runTrigger(s,'phaseEnd')}"],
  ['Trading Card Scalper (shop top)',"G.shop=[slug('Operative Paperclip')];G.shopDeck=[slug('Operative Paperclip')];const s=H.put('Trading Card Scalper',0,0);let c=null;","async()=>{discardCard(s)}"],
];
for(const [n,setup,fn] of EFF)S['Q: Operative Paperclip played by '+n]=QF(`
  H.reset();Q();${setup}const r=await H.run(${fn},A({want:typeof c==='object'?c:null,d:1,other:q=>{const i=document.querySelector('#modal input[data-ans]');if(i){i.value='Operative Paperclip';return /Guess/}return /may|again|Activate/i.test(q.title)?null:undefined}}));
  const p=G.districts[1].cards.find(k=>def(k).name==='Operative Paperclip');
  out.push([${JSON.stringify(n)},[r.err,!!p,p&&p.acts,qn()],[null,true,1,1]])`);

// ---- a corporation's Activate is an activation of its District's type (not a card) ----
const AT=`const qn=()=>G.log.filter(l=>/^Q triggers/.test(l)).length,nT=n=>G.log.filter(l=>l.startsWith(n+' triggers')).length;
  const purple=(d=0)=>H.policy(/Classified cards played here/,d);
  const act=(extra)=>{const seen=[];return q=>{if(menu(q))return extra||/^Activate: gain/;if(q.t==='target')return findCard([...G.target.ok][0]);if(/which player/.test(q.title))return G.players[0];return /Done/.test((q.buttons||[]).join(' '))?/Done/:null}};`;
const A2=body=>new Function(`return async()=>{${CLICK}${AT}const out=[];${body};return out}`)();
S['a purple corporation: its resource Activate triggers Q, Lizard and Israel']=A2(`
  H.reset();purple();const q=H.put('Q',0,0),l=H.put('Lizard',0,1),i=H.put('Israel',0,2);const k=corp();const s=H.put('Satan',1,0);G.players[0].deck=[mk(slug('Voter'),0)];G.players[1].deck=[mk(slug('Voter'),1)];
  const r=await click(act());out.push(['no error',r.err,null],['used',k.used,true],['Q',qn(),1],['Lizard',nT('Lizard'),1],['Israel',nT('Israel'),1],['Satan stays quiet: not a card',[nT('Satan'),G.players[0].hand.length+G.players[1].hand.length],[0,0]]);
  const r2=await click(act());out.push(['once a turn',[qn(),nT('Lizard')],[1,1]])`);
S['a purple corporation: a granted Activate triggers them too']=A2(`
  H.reset();purple();H.put('Q',0,0);H.put('Lizard',0,1);const dove=H.put('Dove',0,1);def(dove);const k=corp();G.players[0].deck=[mk(slug('Voter'),0),mk(slug('Voter'),0)];
  const g=grantedActs;grantedActs=(f,c)=>f&&f.includes('Conspiracy')&&!c?[[dove,{do:[{a:'draw',n:1,who:'me'}]}]]:g(f,c);
  const r=await click(act(/Dove grants/));out.push(['no error',r.err,null],['granted',[k.used,H.logged(/granted Activate on a corporation/)],[true,true]],['once each',[qn(),nT('Lizard')],[1,1]])`);
S['a corporation and Q: only Q in that District, only the controller\'s Lizard, only a purple policy']=A2(`
  H.reset();purple();H.put('Q',0,1);H.put('Lizard',1,0);corp();let r=await click(act());
  out.push(['Q elsewhere and the opponent\\'s Lizard',[r.err,qn(),nT('Lizard')],[null,0,0]]);
  H.reset();blue();H.put('Q',0,0);H.put('Lizard',0,0);corp();r=await click(act());out.push(['blue District',[r.err,qn(),nT('Lizard'),G.players[0].pop],[null,0,0,2]]);
  H.reset();H.put('Q',0,0);H.put('Lizard',0,0);corp();r=await click(act());out.push(['no policy',[r.err,qn(),nT('Lizard')],[null,0,0]])`);
S['the corporation type follows a change of policy']=A2(`
  H.reset();blue();H.put('Q',0,0);const k=corp();await click(act());out.push(['blue',qn(),0]);k.used=false;purple();await click(act());out.push(['now purple',qn(),1]);k.used=false;blue();await click(act());out.push(['blue again',qn(),1])`);
S['a bot activating a purple corporation triggers its Lizard and Q']=A2(`
  H.reset();G.players[1].ai=makeAI('hard');purple();H.put('Lizard',1,0);H.put('Q',1,0);const k=corp(1);G.ui={mode:'activate',p:1};
  const r=await H.run(()=>aiActivate(G.players[1]),act());out.push(['no error',r.err,null],['once each',[k.used,qn(),nT('Lizard')],[true,1,1]])`);
S['cancelling a corporation\'s granted Activate takes the trigger back']=A2(`
  H.reset();purple();H.put('Lizard',0,1);const dove=H.put('Dove',0,1);const k=corp();
  const g=grantedActs;grantedActs=(f,c)=>f&&f.includes('Conspiracy')&&!c?[[dove,{do:[{a:'moveZone',to:'discard',tgt:{kind:'unit',where:'any',owner:'any'}}]}]]:g(f,c);
  let cancelled=false;const r=await H.run(async()=>{corpClick(0,0);for(let n=0;n<300&&(G.busy||G.target||!document.getElementById('modal').hidden);n++)await H.sleep(10)},q=>{if(menu(q))return /Dove grants/;if(q.t==='target'&&G.target.back){cancelled=true;return BACK}return undefined});
  out.push(['no error',r.err,null],['cancel offered',cancelled,true],['taken back',[k.used,nT('Lizard'),G.pending.length],[false,0,0]])`);
S['Q: a Classified card activated as it is revealed is an activation (Lizard sees it), declined is not']=QF(`
  const go=async name=>{H.reset();Q();H.put('Lizard',0,0);const c=H.zone(name,0,'classified');const r=await H.run(async()=>{await playClassified(G.players[0],c,1)},A({d:1}));return [r.err,qn(),G.log.filter(l=>/^Lizard triggers/.test(l)).length]};
  out.push(['Anunnaki activated: classified play and activation',await go('Anunnaki'),[null,2,1]]);out.push(['Lizard: classified play only',await go('Lizard'),[null,1,0]])`);
S['Q: a Classified Operative Paperclip revealed there is both a Classified play and an activation']=QF(`
  H.reset();Q();const c=H.zone('Operative Paperclip',0,'classified');const r=await H.run(async()=>{await playClassified(G.players[0],c,1)},A({d:1}));out.push(['two conditions',[typeof playClassified,r.err,qn()],['function',null,2]])`);

(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  for(const [name,fn] of Object.entries(S)){
    if(process.env.FIXI&&!name.includes(process.env.FIXI))continue;
    const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message));
    await page.goto('file://'+path.join(tmp,'p.html'));await page.waitForFunction(()=>typeof newGame==='function');await page.evaluate(`(${install})()`);
    let res;
    try{res=await Promise.race([page.evaluate(`(${fn})()`),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),20000))])}
    catch(e){res=[['ran',e.message.split('\n')[0],'ok']]}
    const bad=res.filter(([,g,w])=>JSON.stringify(g)!==JSON.stringify(w));if(errs.length)bad.push(['page errors',errs[0],'none']);
    if(bad.length){fail++;console.log('FAIL',name,bad.map(([n,g,w])=>`\n     ${n}: got ${JSON.stringify(g)}, want ${JSON.stringify(w)}`).join(''))}else{pass++;console.log('PASS',name)}
    await page.close();
  }
  await b.close();fs.rmSync(tmp,{recursive:true,force:true});
  console.log(`fixes-i: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
