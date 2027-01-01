#!/usr/bin/env node
// Colin's five rule fixes: responding to conditional Activates, Coyote at Clean up, "least VP" policies with ties, Entrenched costs every turn, Panther from any zone.
// Usage: node cardtests/fixes-h.cjs <codeDir>   (real prompts, like fixes-e.cjs; FIXH=text runs only the cases whose name contains it)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixesh-'));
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

/* ---------- 1. responding to conditional Activates ---------- */
// answer the response window: "Yes, show" then reveal `who`'s card into District 0, else Pass; anything else from `other`
const RESP=`const resp=(card,other,d=0)=>q=>{if(/respond to/.test(q.title)){if(q.buttons.some(b=>/^Yes, show/.test(b)))return card&&G.players[card.owner].classified.includes(card)&&q.title.startsWith(G.players[card.owner].name)?/^Yes, show/:null;return card&&G.players[card.owner].classified.includes(card)&&q.title.startsWith(G.players[card.owner].name)?card:null}if(/which district/i.test(q.title))return {D:d};return other?other(q):undefined};`;
const F=body=>new Function(`return async()=>{${RESP}const out=[];${body};return out}`)();

const oldProphecy=`DEFAULT_RULES.Prophecy={abilities:[{on:'activate',if:'units3Here',do:[{a:'gain',res:'vp',n:1,who:'me'}]}]};compileCard(slug('Prophecy'));`;
S['1 unmet, a Classified card turns it on (own card)']=F(oldProphecy+`
  H.reset();const c=H.put('Prophecy',0);H.put('Voter',1);H.put('Voter',0);const k=H.zone('Voter',0,'classified');
  const r=await H.run(H.act(c),resp(k));
  out.push(['no error',r.err,null],['window opened',H.asked(r,/respond to/)>0,true],['VP',G.players[0].vp,1],['used',!!c.activated,true])`);
S['1 unmet and nobody responds: nothing happens']=F(oldProphecy+`
  H.reset();const c=H.put('Prophecy',0);H.put('Voter',1);H.put('Voter',0);H.zone('Voter',1,'classified');
  const r=await H.run(H.act(c),resp(null));
  out.push(['no error',r.err,null],['window opened',H.asked(r,/respond to/)>0,true],['VP',G.players[0].vp,0],['logged',H.logged(/condition not met/),true],['stack',G.stack.length,0])`);
S['1 unmet and nobody can respond: no prompts, as before']=F(`
  H.reset();const c=H.put('DD',0);H.put('Voter',1);H.put('Voter',1);
  const r=await H.run(H.act(c),()=>undefined);
  out.push(['no error',r.err,null],['prompts',r.seen.length,0],['logged',H.logged(/condition not met/),true])`);
S['1 met on activation, a response breaks it']=F(oldProphecy+`
  H.reset();const c=H.put('Prophecy',0);H.put('Voter',0);H.put('Voter',0);H.put('Voter',1);const k=H.zone('Voter',1,'classified');
  const r=await H.run(H.act(c),resp(k));
  out.push(['no error',r.err,null],['VP',G.players[0].vp,0],['logged',H.logged(/condition not met/),true])`);
S['1 unmet with a target (Voter Fraud): target chosen, window, then it resolves']=F(`
  H.reset();const c=H.put('Voter Fraud',0);const t=H.put('Voter',1,1);t.votes=2;H.put('Voter',1);H.put('Voter',0);const k=H.zone('Voter',0,'classified');
  const r=await H.run(H.act(c),resp(k,q=>q.t==='target'?t:undefined));
  out.push(['no error',r.err,null],['target asked before the window',r.seen.findIndex(s=>/target/i.test(s))<r.seen.findIndex(s=>/respond to/.test(s)),true],['vote moved',[t.votes,c.votes],[1,1]])`);
S['1 costs are paid at activation; unmet and nobody can respond: no payment']=F(`
  const ab={on:'activate',if:'units3Here',pay:{money:1},do:[{a:'gain',res:'vp',n:1,who:'me'}]};
  H.reset();let c=H.put('Voter',0);H.put('Voter',1);G.players[0].money=3;
  let r=await H.run(()=>runAbility(c,ab),()=>undefined);
  out.push(['nobody: not paid',G.players[0].money,3]);
  H.reset();c=H.put('Voter',0);H.put('Voter',1);G.players[0].money=3;H.zone('Voter',1,'classified');let atWindow=null;
  r=await H.run(()=>runAbility(c,ab),q=>{atWindow=G.players[0].money;return null});
  out.push(['no error',r.err,null],['paid before the window',atWindow,2],['stays paid',G.players[0].money,2],['VP',G.players[0].vp,0])`);
S['1 need (Internet Forum Consultant): a Classified unit makes it possible']=F(`
  H.reset();const c=H.put('Internet Forum Consultant',0);const a=H.put('Voter',0);const k=H.zone('Voter',0,'classified');
  const r=await H.run(H.act(c),resp(k,q=>q.t==='target'?(q.title.length&&!a.__t?(a.__t=1,a):k):/Yes|No/.test((q.buttons||[]).join())?null:undefined));
  out.push(['no error',r.err,null],['vote on the first',a.votes,1],['second unit was targeted at resolution',H.logged(/draws|skip/i),true])`);
S['1 step conditions (Mafia for Hire): a response changes popularity, the kill picks its target at resolution']=F(`
  H.reset();const c=H.put('Mafia for Hire',0);const t=H.put('Voter',1,1);G.players[0].money=2;const k=H.zone('Cartel',0,'classified');
  const r=await H.run(H.act(c),resp(k,q=>q.t==='target'?t:null));
  out.push(['no error',r.err,null],['pop negative after the reveal',G.players[0].pop<0,true],['target killed',G.players[1].discard.includes(t),true])`);
S['1 Phase End ability, unmet, a response turns it on']=F(`
  H.reset();const c=H.put('Voter',0);H.put('Voter',1);const k=H.zone('Voter',0,'classified');G.phase='Phase end';
  const r=await H.run(()=>runAbility(c,{on:'phaseEnd',if:'units3Here',do:[{a:'gain',res:'vp',n:1,who:'me'}]}),resp(k));
  out.push(['no error',r.err,null],['VP',G.players[0].vp,1])`);

/* ---------- 2. Coyote at Clean up ---------- */
// Fish Ins-style "when discarded" counter: AI Polycule etc. are avoided; Ghostly Grifter gains 2 popularity when discarded from hand or by an effect
S['2 Coyote leaving play at Clean up still doubles the hand discard']=F(`
  H.reset();const k=H.put('Coyote',0);k.entX=0;const g=H.zone('Ghostly Grifter',0,'hand');G.phase='Clean up';
  const r=await H.run(async()=>{await cleanUpPlay();await discardFromHand(g);if(typeof G.cleanDbl!=='undefined')delete G.cleanDbl},()=>null);
  out.push(['no error',r.err,null],['Coyote left',G.players[0].discard.includes(k),true],['popularity +2 twice',G.players[0].pop,4])`);
S['2 the whole Clean up through playRound']=F(`
  H.reset();const k=H.put('Coyote',0);k.entX=0;H.zone('Ghostly Grifter',0,'hand');
  G.phase='Clean up';
  const src=cleanUpHands.toString();
  await H.run(async()=>{await cleanUpPlay();for(const p of G.players)for(const c of p.hand.slice())await discardFromHand(c);G.cleanDbl=null},()=>null);
  out.push(['the hand discard clears the snapshot',/discardFromHand\\(c\\)\\}\\s*(\\/\\/[^\\n]*)?\\n?\\s*G\\.cleanDbl=null/.test(src),true],['popularity',G.players[0].pop,4],['no doubling afterwards',discardDoublers(0),0])`);
S['2 a live Coyote is not counted twice; an opponent is not doubled; a Coyote in hand does not double']=F(`
  H.reset();const k=H.put('Coyote',0);k.entX=1;G.phase='Clean up';await H.run(()=>cleanUpPlay(),()=>null);
  out.push(['stays and counts once',discardDoublers(0),1],['opponent',discardDoublers(1),0]);
  H.reset();H.zone('Coyote',0,'hand');G.phase='Clean up';await H.run(()=>cleanUpPlay(),()=>null);
  out.push(['from hand',discardDoublers(0),0]);
  H.reset();const s=H.put('Coyote',0);s.entX=0;s.silenced=true;G.phase='Clean up';await H.run(()=>cleanUpPlay(),()=>null);
  out.push(['silenced',discardDoublers(0),0])`);
S['2 search simulation Clean up']=F(`
  H.reset();const k=H.put('Coyote',0);k.entX=0;H.zone('Ghostly Grifter',0,'hand');G.pending=[];
  _simCleanupStep();const n=G.pending.filter(q=>q.c&&q.c.id===slug('Ghostly Grifter')).length;
  out.push(['two copies queued',n,2],['cleared',discardDoublers(0),0])`);

/* ---------- 2b. Post Birth Abortion: "may skip discarding" at Clean up ---------- */
// The turn's own Clean up (cleanUpPlay, then cleanUpHands). Its controller is asked which cards to keep; chooseKeep is stubbed to keep all.
const PBA=`const asked=[],ck=chooseKeep;chooseKeep=async p=>{asked.push(p.idx);return []};
  const setup=()=>{H.reset();G.phase='Clean up';asked.length=0;const s=H.put('Post Birth Abortion',0,0);H.zone('Voter',0,'hand');H.zone('Voter',0,'hand');H.zone('Voter',1,'hand');return s};
  const clean=()=>H.run(async()=>{await cleanUpPlay();await cleanUpHands()},()=>null);
  const hands=()=>G.players.map(p=>p.hand.length);`;
const P2=body=>new Function(`return async()=>{${PBA}const out=[];try{${body}}finally{chooseKeep=ck}return out}`)();
S['2b Post Birth Abortion: its controller keeps the hand although the card itself leaves at Clean up']=P2(`
  const s=setup();const r=await clean();
  out.push(['no error',r.err,null],['keep prompt',asked.slice(),[0]],['the card left',G.players[0].discard.includes(s),true],['hand kept, the opponent discards',hands(),[2,0]],['money',[G.players[0].money,G.players[1].money],[0,1]],['flag cleared',G.players.map(p=>!!p.skipDiscard),[false,false]]);
  asked.length=0;G.phase='Clean up';const r2=await clean();
  out.push(['next Clean up without it',[r2.err,asked,hands(),G.players[0].money],[null,[],[0,0],2]])`);
S['2b a silenced Post Birth Abortion gives nothing']=P2(`
  const s=setup();s.silenced=true;const r=await clean();
  out.push(['no error',r.err,null],['no prompt',asked,[]],['both discard',hands(),[0,0]])`);
S['2b search simulation Clean up with Post Birth Abortion']=P2(`
  const s=setup();G.pending=[];_simCleanupStep();
  out.push(['the card left',G.players[0].discard.includes(s),true],['hand kept, the opponent discards',hands(),[2,0]]);
  G.phase='Clean up';_simCleanupStep();out.push(['next one discards',hands(),[0,0]]);
  const t=setup();t.silenced=true;_simCleanupStep();out.push(['silenced',hands(),[0,0]])`);

/* ---------- 3. "least VP" policies ---------- */
const VPS={2:[[0,0],[1,1]],3:[[0,0,0],[2,2,5]],4:[[0,0,0,0],[1,1,1,4]]};
S['3 extra activation: every player tied for least VP gets it (2, 3, 4 players)']=F(`
  for(const [n,list] of Object.entries(${JSON.stringify(VPS)}))for(const vp of list){
    H.reset(+n);H.policy(/activate a card here twice/);G.players.forEach((p,i)=>p.vp=vp[i]);
    const cs=G.players.map((p,i)=>H.put('AI',i));G.players.forEach(p=>{H.zone('Voter',p.idx,'hand');H.zone('Voter',p.idx,'hand')});
    const got=[],want=vp.map(v=>v===Math.min(...vp));
    for(const c of cs){const p=G.players[c.owner];G.ui={mode:'activate',p:p.idx};G.viewer=p.idx;
      await H.run(H.act(c),q=>q.buttons?q.buttons[0]&&def(p.hand[0]):p.hand[0]);
      const again=extraLeft(c)>0&&hasActsLeft(p)&&canQuickAct(c)&&actionable(c);
      if(again)await H.run(H.act(c),q=>q.buttons?def(p.hand[0]):p.hand[0]);
      got.push(again&&p.money===4&&!hasActsLeft(p))}
    out.push([n+' players, VP '+vp,got,want]);
  }`);
S['3 extra activation follows VP changes during the turn']=F(`
  H.reset();H.policy(/activate a card here twice/);const a=H.put('AI',0);const p=G.players;
  p[0].vp=1;const before=extraLeft(a);p[1].vp=2;const after=extraLeft(a);
  out.push(['not least, then least',[before,after],[0,1]])`);
S['3 Phase end Entrench: each tied player is asked in turn, None by one does not end it']=F(`
  for(const [n,list] of Object.entries(${JSON.stringify(VPS)}))for(const vp of list){
    H.reset(+n);H.policy(/choose a card here to gain Entrench/);G.players.forEach((p,i)=>p.vp=vp[i]);G.phase='Phase end';
    const x=H.put('Voter',0),y=H.put('Voter',1);const least=G.players.filter(p=>p.vp===Math.min(...vp)).map(p=>p.idx);
    const askers=[];let k=0;
    const r=await H.run(()=>policyPhaseEnd(),q=>{askers.push(q.actor);return k++===0?null:y});
    out.push([n+' players, VP '+vp+': asked',[r.err,askers],[null,least]],[n+' players: the second choice applies',y.entX,1]);
    H.reset(+n);H.policy(/choose a card here to gain Entrench/);G.players.forEach((p,i)=>p.vp=vp[i]);G.phase='Phase end';
    const x2=H.put('Voter',0),y2=H.put('Voter',1);k=0;
    await H.run(()=>policyPhaseEnd(),()=>k++%2?y2:x2);
    out.push([n+' players: different cards both gain it',[x2.entX,y2.entX],[1,least.length>1?1:0]]);
  }`);
S['3 Phase end Entrench: tied bots each pick (ai.js and rl.js)']=F(`
  for(const lv of ['hard','rl']){
    H.reset(4,[0,1,2,3].map(()=>null));G.players.forEach(p=>{p.ai=makeAI(lv);p.ai.eps=0});H.policy(/choose a card here to gain Entrench/);G.phase='Phase end';
    const cs=G.players.map((p,i)=>H.put('Voter',i));
    const r=await H.run(()=>policyPhaseEnd());
    out.push([lv+': each bot entrenches its own card',[r.err,cs.map(c=>c.entX)],[null,[1,1,1,1]]]);
  }`);
S['3 policy text']=F(`
  out.push(['activate',POLICY_DATA.filter(p=>p.text==='Each player with the least VP may activate a card here twice.').length,1],['entrench',POLICY_DATA.filter(p=>p.text==='Phase end: Each player with the least VP may choose a card here to gain Entrench 1.').length,1])`);

/* ---------- 4. Entrenched costs every turn ---------- */
S['4 Book Worm pays at every Clean up, or leaves']=F(`
  H.reset();const c=H.put('Book Worm',0);H.zone('Voter',0,'discard');H.zone('Voter',0,'discard');G.phase='Clean up';
  let n=0;const yes=q=>{if(/pay to keep/.test(q.title)){n++;return true}return q.t==='target'?G.players[0].discard[0]:def(G.players[0].discard[0])};
  let r=await H.run(()=>cleanUpPlay(),yes);out.push(['turn 1: stays',[r.err,inPlay(c),n,G.players[0].purged.length],[null,true,1,1]]);
  r=await H.run(()=>cleanUpPlay(),yes);out.push(['turn 2: pays again',[r.err,inPlay(c),n,G.players[0].purged.length],[null,true,2,2]]);
  r=await H.run(()=>cleanUpPlay(),yes);out.push(['turn 3: nothing to purge, leaves',[r.err,inPlay(c),G.players[0].discard.includes(c)],[null,false,true]])`);
S['4 Book Worm: no, and it leaves; Entrench X keeps it without paying']=F(`
  H.reset();let c=H.put('Book Worm',0);H.zone('Voter',0,'discard');G.phase='Clean up';
  let r=await H.run(()=>cleanUpPlay(),()=>null);out.push(['declined',[r.err,inPlay(c)],[null,false]]);
  H.reset();c=H.put('Book Worm',0);c.entX=1;H.zone('Voter',0,'discard');G.phase='Clean up';
  r=await H.run(()=>cleanUpPlay(),()=>undefined);out.push(['entX',[r.err,inPlay(c),r.seen.length,c.entX],[null,true,0,0]])`);
S['4 the manual Mark Entrenched still lasts on other cards']=F(`
  H.reset();const c=H.put('Voter',0);c.keep=true;G.phase='Clean up';await H.run(()=>cleanUpPlay(),()=>null);await H.run(()=>cleanUpPlay(),()=>null);
  out.push(['stays',inPlay(c),true])`);
S['4 conditional Entrenched cards are checked at every Clean up']=F(`
  for(const name of ['Bear','Bull','Protestor','Synthetic Flock']){
    H.reset();const c=H.put(name,0);let found=null;
    // make the condition true or false by changing the board, then check the Clean up follows staysEntrenched both times
    const d=def(c);out.push([name+': condition is evaluated live',typeof d.entrenched,'function']);
    const real=d.entrenched;let on=true;d.entrenched=()=>on;G.phase='Clean up';
    await H.run(()=>cleanUpPlay(),()=>null);const first=inPlay(c);on=false;await H.run(()=>cleanUpPlay(),()=>null);
    out.push([name+': stays while true, leaves when false',[first,inPlay(c),!!c.keep],[true,false,false]]);d.entrenched=real;
  }`);
S['4 bots pay with a junk card at every Clean up']=F(`
  for(const lv of ['medium','hard','rl']){
    H.reset(2);const p=G.players[0];p.ai=makeAI(lv);p.ai.eps=0;const c=H.put('Book Worm',0);const st=H.zone('Voter',0,'discard');H.zone('Voter',0,'discard');H.zone('Coyote',0,'discard');G.phase='Clean up';
    let stayed=0;for(let i=0;i<2;i++){const r=await H.run(()=>cleanUpPlay());if(r.err)return [['err',r.err.slice(0,600),null]];if(inPlay(c))stayed++}
    out.push([lv+': paid at both Clean ups',[stayed,p.purged.length],[2,2]]);
  }`);
S['4 search simulation: Book Worm pays if it can']=F(`
  H.reset();const c=H.put('Book Worm',0);H.zone('Voter',0,'discard');
  _simCleanupStep();const first=[inPlay(c),G.players[0].purged.length,!!c.keep];_simCleanupStep();
  out.push(['paid, then left',[first,inPlay(c)],[[true,1,false],false]])`);
/* ---------- 5. Panther: cannot be targeted by opponents however it arrives, and nothing is asked ---------- */
// Run one route; prompts: District 1, first Yes-less choice. A prompt titled "Panther:" counts as asked.
const PAN=`
const pan=async(o,route,setup)=>{
  H.reset();if(setup)setup();const st={};let asked=0,who=[];const me=G.players[0];
  const r=await H.run(async()=>{await route(st)},q=>{
    if(q.buttons&&/^Panther:/.test(q.title)&&q.buttons.includes('Yes')){asked++;who.push(q.actor);return o.no?null:true}
    if(/respond to/.test(q.title)){const k=st.resp;if(q.buttons.some(b=>/^Yes, show/.test(b)))return k&&k.owner===0?/^Yes, show/:null;return k&&G.players[0].classified.includes(k)?k:null}
    if(q.t==='target'){if(q.kind==='district')return {D:st.d!=null?st.d:1};const cs=[...G.target.ok].map(findCard);return cs.find(c=>c&&c.id===slug('Panther'))||st.pick||cs[0]||null}
    if(q.buttons.includes('Not now'))return /not now/i;
    const pc=q.buttons.find(b=>b.startsWith('Panther'));if(pc)return /^Panther/;
    if(q.buttons.includes('Yes'))return true;
    return /./});
  const c=allInPlay().find(c=>c.id===slug('Panther'));
  return {err:r.err,asked,who,inPlay:!!c,cant:!!(c&&hasCant(c,'targetOpp')),owner:c?c.owner:null}};
const got=(label,r,owner=0)=>out.push([label,[r.err,r.asked,r.owner,r.inPlay,r.cant],[null,0,owner,true,true]]);
const run=(c,steps,d=0)=>runAbility(c,{on:'activate',do:steps},G.players[c.owner]);
const real=(name,d=0,o=0)=>{const c=H.put(name,o,d);G.ui={mode:'activate',p:o};G.viewer=o;return applyTool(c,'act')};
const lay=(c,d)=>{G.ui={mode:'lay',p:c.owner,sel:c.uid,classifiedPlayed:false};layTo(d)};
`;
const P=body=>new Function(`return async()=>{${PAN}const out=[];${body};return out}`)();
S['5 laid from hand and revealed']=P(`
  got('lay + reveal',await pan({},async()=>{const c=H.zone('Panther',0,'hand');G.phase='Lay';lay(c,0);revealAll()}));
  got('lay, take back, lay in another District, reveal',await pan({},async()=>{const c=H.zone('Panther',0,'hand');G.phase='Lay';lay(c,0);layUndo(c.uid);lay(c,1);revealAll()}));
  got('left play earlier, then drawn and laid',await pan({},async()=>{const c=H.put('Panther',0);removeCard(c);resetCard(c);G.players[0].deck.push(c);drawCards(G.players[0],1);G.phase='Lay';lay(c,0);revealAll()}))`);
S['5 Classified reveal']=P(`
  got('own turn',await pan({},async()=>{const c=H.zone('Panther',0,'classified');await playClassified(G.players[0],c,0)}));
  got('own turn, District asked',await pan({},async()=>{const c=H.zone('Panther',0,'classified');await playClassified(G.players[0],c)}));
  got('as a response',await pan({},async st=>{const a=H.put('Voter',1);st.resp=H.zone('Panther',0,'classified');st.d=0;await runAbility(a,{on:'activate',do:[{a:'gain',res:'money',n:1,who:'me'}]})}));
  got('in Phase end',await pan({},async st=>{G.phase='Phase end';const a=H.put('Voter',1);st.resp=H.zone('Panther',0,'classified');st.d=0;await runAbility(a,{on:'phaseEnd',do:[{a:'gain',res:'money',n:1,who:'me'}]})}))`);
S['5 from the top of a deck']=P(`
  for(const name of ['State-Assigned Body','Rally','Clockwork Elves'])got(name,await pan({},async()=>{G.players[0].pop=name==='Rally'?5:0;G.players[0].upop=G.players[0].popStart=G.players[0].pop;H.zone('Panther',0,'deck');await real(name)}))`);
S['5 from discard and the purge pile']=P(`
  got('Cartel',await pan({},async()=>{H.zone('Panther',0,'discard');await real('Cartel')}));
  got('GOD',await pan({},async()=>{H.zone('Panther',0,'purged');await real('GOD')}));
  got("GOD, an opponent's purge pile",await pan({},async()=>{H.zone('Panther',1,'purged');await real('GOD')}));
  got("Exorcist, an opponent's purge pile",await pan({},async()=>{H.zone('Panther',1,'purged');const c=H.put('Exorcist',0);await runTrigger(c,'phaseEnd')}))`);
S['5 swap, toZone play, moved after arriving, shop, createCard, sandbox move']=P(`
  got('swap policy',await pan({},async st=>{H.policy(/swap 1 of their cards here/);st.pick=H.put('Voter',0);H.zone('Panther',0,'deck');await runDistrictTrigger(0,'electionStart',G.players[0])}));
  got('toZone play',await pan({},async()=>{const k=H.zone('Panther',0,'discard');const c=H.put('Voter',0);await run(c,[{a:'toZone',tgt:{kind:'card',where:'any',owner:'me',zones:['discard']},zone:'play'}])}));
  got('moved after arriving (Deep State)',await pan({},async()=>{const k=H.zone('Panther',0,'hand');const w=H.put('Voter',0);await moveAfter(G.players[0],w,{c:k,from:'deck',to:'hand'},'play')}));
  got('shop into play',await pan({},async()=>{const c=H.put('Voter',0);const i=slug('Panther');G.shop=[i,i,i];await run(c,[{a:'moveZone',from:'shop',to:'play',pile:'choose',n:1}])}));
  got('createCard',await pan({},async()=>{const c=H.put('Voter',0);await run(c,[{a:'createCard',id:slug('Panther'),to:'play',where:'here',who:'me'}])}));
  got('sandbox move from hand',await pan({},async()=>{const c=H.zone('Panther',0,'hand');await moveTo(c,'play')}))`);
S['5 the new controller is asked']=P(`
  got('played under another control (Transition)',await pan({},async()=>{H.zone('Panther',1,'discard');await real('Transition')}));
  got('played by an opponent from hand (bot seat order)',await pan({},async()=>{const c=H.zone('Panther',1,'classified');await playClassified(G.players[1],c,0)}),1)`);
S['5 playing under low popularity changes nothing, and it is protected']=P(`
  const r=await pan({},async()=>{const c=H.zone('Panther',0,'hand');G.players[0].pop=G.players[0].popStart=G.players[0].upop=-10;G.phase='Lay';lay(c,0);revealAll()});got('at -10',r)`);
S['5 no offer for a District move or a control change']=P(`
  let r=await pan({},async()=>{const c=H.put('Panther',0);await run(c,[{a:'moveZone',to:'district',tgt:'self'}])});
  out.push(['move',[r.err,r.asked],[null,0]]);
  r=await pan({},async()=>{const c=H.put('Panther',0);takeControl(c,G.players[1],'leaves')});
  out.push(['control change',[r.err,r.asked,r.owner],[null,0,1]]);
  r=await pan({},async()=>{const c=H.put('Panther',0);await moveTo(c,'play')});
  out.push(['sandbox move between Districts',[r.err,r.asked],[null,0]])`);
(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  for(const [name,fn] of Object.entries(S)){
    if(process.env.FIXH&&!name.includes(process.env.FIXH))continue;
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
  console.log(`fixes-h: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
