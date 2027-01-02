#!/usr/bin/env node
// Foreign Advisory, AI OVERLORDS, Canvasser (new); Feminist, M.E.T.A, Space Laser (changed).
// Usage: node cardtests/fixes-k.cjs <codeDir>   (real prompts, like fixes-h.cjs; FIXJ=text runs only the cases whose name contains it)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixesk-'));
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
const PRE=`
const id=n=>slug(n),cardOf=n=>G.districts.flatMap(d=>d.cards).find(c=>c.id===slug(n));
// prompts: modes in order, cards by name or object, District numbers, seats
const script=(...q)=>p=>{if(/respond to/.test(p.title))return /Pass/;if(/Activate it now/.test(p.title))return /Not now/;const v=q.shift();if(v===undefined)return undefined;
  if(typeof v==='number')return {D:v};if(v&&v.seat!=null)return G.players[v.seat];if(p.t==='target'&&typeof v==='string')return cardOf(v);return v};
`;
const F=body=>new Function(`return async()=>{${PRE}const out=[];${body};return out}`)();
const S={};
const HELP=`
const ais=o=>allInPlay().filter(c=>c.id===TOKEN_ID&&(o==null||c.owner===o));
const vp=()=>G.players.map(p=>p.vp),corps=(o,ns)=>ns.forEach((n,d)=>{for(let i=0;i<n;i++)G.districts[d].corps.push({kind:'corp',owner:o,val:1,used:false})});
const clean=async()=>{G.phase='Clean up';await cleanUpPlay();await cleanUpHands()};
const noBonus=()=>G.players.forEach(p=>{p.upHit=p.downHit=true}); // the net +3/-3 popularity bonus would add votes of its own
const voteUI=()=>{for(const p of G.players)p.ai=null};
`;
const G_=body=>new Function(`return async()=>{${PRE}${HELP}const out=[];${body};return out}`)();
const any=()=>{};
/* ---------- Foreign Advisory ---------- */
S['Foreign Advisory: VP from play and from hand at Clean up, each its controller']=G_(`
  H.reset();H.put('Foreign Advisory',0);H.zone('Foreign Advisory',1,'hand');const r=await H.run(clean,()=>undefined);
  out.push(['no error',r.err,null],['VP',vp(),[1,1]])`);
S['Foreign Advisory: not outside Clean up (killed, discarded by an effect, bought)']=G_(`
  H.reset();const a=H.put('Foreign Advisory',0),b=H.zone('Foreign Advisory',0,'hand');let r=await H.run(async()=>{discardCard(a);await discardFromHand(b)},()=>undefined);
  G.players[0].money=9;G.shop=[id('Foreign Advisory')];G.phase='Buy';r=await H.run(()=>buyCard(G.players[0],0),()=>undefined);
  out.push(['no error',r.err,null],['all in discard',G.players[0].discard.length,3],['no VP',vp(),[0,0]])`);
const ELECT=(pick,local)=>G_(`
  H.reset();G.districts.forEach(d=>d.policy={...NO_POLICY});const fa=H.zone('Foreign Advisory',1,'hand');
  H.put('Mail in Voting',0,0);const oo=H.put('Voter',1,1);oo.atkMod=5;
  G.players[0].ai=null;const offered=[];const real=offerPolicy;
  window.step=async(mode,p)=>({cand:p.idx,amt:${local?'0':'p.idx===0?10:0'},locs:p.idx===1?[1]:[],store:0});
  if(${local})G.players.forEach(p=>p.pop=0);
  let r=await H.run(()=>election(),q=>{if(/draws a policy/.test(q.title)){offered.push(q.title);const mine=/^A /.test(q.title);if(mine&&${pick==='declined'})return /Discard/;return /Enact in|Discard/}if(q.t==='target')return {D:0};return /Pass|No/});
  const enacted=!!G.presPolicy;r=await H.run(clean,()=>undefined);
  out.push(['no error',r.err,null],['President policy enacted',enacted,${pick==='enacted'}],['Foreign Advisory VP gained',G.players[1].discard.includes(fa),true])`);
S['Foreign Advisory: President enacts: no VP; declines: VP; local policy only: VP; nobody wins: VP']=G_(`
  const runE=async(mode)=>{
    H.reset();const fa=H.zone('Foreign Advisory',1,'hand');H.put('Mail in Voting',0,0);const u=H.put('Voter',1,1);u.atkMod=5;
    const nobody=mode==='nobody';
    window.step=async(m,p)=>({cand:p.idx,amt:nobody?0:p.idx===0?8:0,locs:p.idx===1?[1]:[],store:0});
    const titles=[];const ask=window.choose;
    window.choose=(t,o,x)=>{if(/draws a policy/.test(t)){titles.push(t);const pres=/^A /.test(t);const v=pres&&mode==='declined'?-1:(x.pick.districts.length>1?0:x.pick.districts[0]);return Promise.resolve(v)}return ask(t,o,x)};
    let r=await H.run(()=>election(),()=>/Pass|No/);window.choose=ask;
    const flag=!!G.presPolicy,before=G.players[1].vp;r=await H.run(clean,()=>undefined);
    return [r.err,flag,G.players[1].vp-before,titles.map(t=>t.split(' ')[0]).join('')]};
  out.push(['enacted',await runE('enacted'),[null,true,0,'AB']],['declined',await runE('declined'),[null,false,1,'AB']],['nobody wins, local policy only',await runE('nobody'),[null,false,1,'B']])`);
S['Foreign Advisory: a new turn forgets the last policy; VP at the target wins at once; silenced does nothing']=G_(`
  H.reset();G.presPolicy=true;const real=window.step;window.step=async()=>{throw new Error('stop')};
  try{await playRound()}catch(e){}window.step=real;out.push(['reset at the start of the turn',!!G.presPolicy,false]);
  H.reset();G.players[0].vp=vpWin()-1;H.put('Foreign Advisory',0);let r=await H.run(async()=>{await clean()},()=>/Main|New game|Look/);
  out.push(['won',[G.over,G.winner,G.players[0].vp===vpWin()],[true,0,true]]);
  H.reset();const s=H.put('Foreign Advisory',0);s.silenced=true;r=await H.run(clean,()=>undefined);out.push(['silenced: nothing',vp(),[0,0]])`);
S['Foreign Advisory: Coyote doubles it']=G_(`
  H.reset();H.put('Coyote',0,1);H.put('Foreign Advisory',0);const r=await H.run(clean,()=>undefined);out.push(['no error',r.err,null],['VP',vp(),[2,0]])`);
/* ---------- Feminist ---------- */
S['Feminist: pays from 0, not from -1; the winning VP ends the game']=G_(`
  H.reset();noBonus();const f=H.put('Feminist',0);G.players[0].vp=vpWin()-1;const r=await H.run(H.act(f),()=>/Main|New game|Look/);
  out.push(['no error',r.err,null],['paid and won',[G.players[0].pop,G.over,G.winner],[-10,true,0]]);
  H.reset();noBonus();const g=H.put('Feminist',0);G.players[0].pop=-1;G.ui={mode:'activate',p:0};out.push(['button closed at -1',actEntries(g,true).map(e=>!!e.used),[true]],['printed popularity',def(g).pop,1])`);
S['Feminist: a bot takes the winning VP even below its popularity floor']=G_(`
  H.reset(2,[0,1]);G.players[0].ai=makeAI('hard');G.players[0].vp=vpWin()-1;H.put('Feminist',0);G.ui={mode:'activate',p:0};
  const r=await H.run(()=>aiActivate(G.players[0]),()=>undefined);out.push(['no error',r.err,null],['won',[G.over,G.winner],[true,0]])`);
/* ---------- M.E.T.A ---------- */
S['M.E.T.A: 7 corporations, create 2, then win in the same turn (3 players)']=G_(`
  H.reset(3);corps(0,[1,3,3]);const m=H.put('M.E.T.A',0);G.ui={mode:'activate',p:0};
  out.push(['second closed at 7',actEntries(m,true).map(e=>!!e.used),[false,true]]);
  let r=await H.run(H.act(m),()=>undefined);out.push(['no error',r.err,null],['corps',G.districts[0].corps.length,3],['open at 9',actEntries(m,true).map(e=>!!e.used),[true,false]]);
  m.__actPick=1;r=await H.run(H.act(m),()=>/Main|New game|Look/);
  out.push(['won',[G.over,G.winner,G.phase],[true,0,'Game over']],['log',H.logged(/controls 9 corporations and wins? RACE/),true],['not a VP line',H.logged(/reaches/),false])`);
S['M.E.T.A: with 8 it cannot win, and the use is not wasted']=G_(`
  H.reset();corps(0,[3,3,2]);const m=H.put('M.E.T.A',0);m.__actPick=1;let r=await H.run(H.act(m),()=>undefined);
  out.push(['no error',r.err,null],['game goes on',!!G.over,false],['second still unused',!!(m.usedAct&&m.usedAct[1]),false],['card unused',!!m.activated,false])`);
S['M.E.T.A: condition checked when it resolves, an opponent corporation does not count']=G_(`
  H.reset();corps(0,[3,3,2]);corps(1,[0,0,1]);const m=H.put('M.E.T.A',0);const a=def(m).rule.abilities[1];
  const r=await H.run(()=>runAbility(m,a,G.players[0]),()=>undefined);out.push(['no error',r.err,null],['not won',!!G.over,false])`);
for(const [name,mk_] of [['hard','makeAI'],['net','net']])S['M.E.T.A: a bot creates 2 and wins ('+name+')']=G_(`
  H.reset(2,[0,1]);G.players[0].ai=makeAI('hard');corps(0,[1,3,3]);H.put('M.E.T.A',0);G.ui={mode:'activate',p:0};
  if('${name}'==='net'){G.players[0].ai=makeAI(typeof RL!=='undefined'&&RL.net?'rl':'hard')}
  const r=await H.run(()=>aiActivate(G.players[0]),()=>undefined);out.push(['no error',r.err,null],['won',[G.over,G.winner],[true,0]])`);
/* ---------- Space Laser ---------- */
S['Space Laser: never itself, in any mode']=G_(`
  H.reset();const sl=H.put('Space Laser',0),v=H.put('Voter',1);const seen=[];
  const r=await H.run(H.act(sl),p=>{if(p.t==='target'){seen.push([...G.target.ok].includes(sl.uid));return v}return /choose mode 1/.test(p.title)?/Classify/:/Top of/});
  out.push(['no error',r.err,null],['itself never offered',seen.includes(true),false]);
  H.reset();const only=H.put('Space Laser',0);const q=await H.run(H.act(only),p=>/choose mode 1/.test(p.title)?/Move/:/Classify/);
  out.push(['alone: nothing happens',[q.err,G.districts[0].cards.includes(only),G.players[0].classified.length],[null,true,0]])`);
/* ---------- AI OVERLORDS ---------- */
S['AI OVERLORDS: a card gaining votes here: its controller plays that many AI, each where they choose']=G_(`
  H.reset();const o=H.put('AI OVERLORDS',0,0),mine=H.put('Protestor',0,0),theirs=H.put('Protestor',1,0),far=H.put('Protestor',1,1);
  let r=await H.run(async()=>{addVotes(theirs,2)},p=>p.kind==='district'?{D:2}:/Not now/);
  out.push(['no error',r.err,null],['opponent plays 2',ais(1).length,2],['in the chosen District',ais(1).every(c=>districtOf(c)===2),true],['mine none',ais(0).length,0]);
  r=await H.run(async()=>{addVotes(o,1)},p=>p.kind==='district'?{D:1}:/Not now/);out.push(['itself counts',ais(0).length,1]);
  r=await H.run(async()=>{addVotes(far,1)},()=>undefined);out.push(['not another District',ais(1).length,2]);
  G.phase='Election';r=await H.run(async()=>{addVotes(mine,3)},()=>undefined);out.push(['nothing in the Election',[r.err,ais(0).length],[null,1]])`);
S['AI OVERLORDS: a card effect (Israel) and the popularity vote trigger it; entering with votes does not']=G_(`
  H.reset();noBonus();H.put('AI OVERLORDS',0,0);const i=H.put('Israel',0,0);let r=await H.run(H.act(i),p=>p.kind==='district'?{D:1}:/Keep|Done|Confirm|OK|Not now/i);
  out.push(['no error',r.err,null],['2 votes, 2 AI',[votesOn(i),ais(0).length],[2,2]]);
  H.reset();noBonus();H.put('AI OVERLORDS',0,0);const m=H.zone('Mail in Voting',0,'hand');r=await H.run(()=>moveTo(m,'play'),p=>p.kind==='district'?{D:0}:/Not now|No|Keep|Done/i);
  out.push(['no error',r.err,null],['entering is not gaining',ais().length,0])`);
S['AI OVERLORDS: every Parasite is Entrenched, everyone\'s and everywhere, until it is silenced']=G_(`
  H.reset();const o=H.put('AI OVERLORDS',0,0),a=H.put('AI',1,2),g=H.put('Ghostly Grifter',1,1),v=H.put('Voter',1,1);
  out.push(['entrenched',[o,a,g,v].map(staysEntrenched),[true,true,true,false]]);
  const r=await H.run(clean,()=>undefined);out.push(['stay at Clean up',[r.err,inPlay(o),inPlay(a),inPlay(g),inPlay(v)],[null,true,true,true,false]]);
  o.silenced=true;out.push(['silenced',[o,a].map(staysEntrenched),[false,false]]);o.silenced=false;o.faceUp=false;out.push(['face down',staysEntrenched(a),false])`);
S['AI OVERLORDS: a chain that feeds itself stops']=G_(`
  H.reset();noBonus();H.put('AI OVERLORDS',0,0);H.put('Education Camp',0,0);H.put('All Natural Test',0,0);const a=H.put('AI',0,0);
  const r=await H.run(async()=>{addVotes(a,1)},p=>p.kind==='district'?{D:0}:/Not now/);out.push(['no error',r.err,null],['at most 30',ais(0).length<=31,true])`);
/* ---------- Canvasser ---------- */
S['Canvasser: vote only while not President; losing the presidency is not a gain']=G_(`
  H.reset();const c=H.put('Canvasser',0);out.push(['President',votesOn(c),0]);G.president=1;const r=await H.run(async()=>{},()=>undefined);
  out.push(['not President',votesOn(c),1],['no popularity',G.players[0].pop,0])`);
S['Canvasser: gains of any card here pay its controller, also in the Election; not elsewhere']=G_(`
  H.reset();H.put('Canvasser',0,0);const o=H.put('Protestor',1,0),far=H.put('Protestor',0,1);
  let r=await H.run(async()=>{addVotes(o,2)},()=>undefined);out.push(['no error',r.err,null],['mine gains',[G.players[0].pop,G.players[1].pop],[2,0]]);
  r=await H.run(async()=>{addVotes(far,2)},()=>undefined);out.push(['not elsewhere',G.players[0].pop,2]);
  G.phase='Election';r=await H.run(async()=>{addVotes(o,1)},()=>undefined);out.push(['in the Election',G.players[0].pop,3])`);
S['Canvasser: leftover votes stored in the Election count before Clean up']=G_(`
  H.reset();noBonus();const c=H.put('Canvasser',0,0);const m=H.put('Moon',0,0);H.put('Mail in Voting',1,1);G.president=0;
  window.step=async(mode,p)=>({cand:p.idx,amt:0,locs:[],store:9});G.districts.forEach(d=>d.policy={...NO_POLICY});m.votes=4;const e=H.put('Moon',1,2);
  const r=await H.run(()=>election(),p=>/Canvasser|Moon/.test(p.title)?/Moon/:p.kind==='target'?m:/Pass|No|Moon/);
  out.push(['no error',r.err,null],['stored',m.votes>0,true],['popularity gained for each',G.players[0].pop,m.votes])`);
S['Canvasser: itself entering, and cards revealed together in either order, each once']=G_(`
  for(const first of ['Canvasser','Mail in Voting']){
    H.reset();noBonus();G.president=1;const names=first==='Canvasser'?['Canvasser','Mail in Voting']:['Mail in Voting','Canvasser'];
    for(const n of names){const c=H.put(n,0,0);c.faceUp=false}
    G.players[0].pop=0;
    const r=await H.run(async()=>{revealAll()},p=>p.t==='target'?cardOf('Protestor'):/Pass|No/);
    const printed=def(cardOf('Canvasser')).pop+def(cardOf('Mail in Voting')).pop;
    out.push(['popularity '+first+' first',[r.err,G.players[0].pop],[null,Math.max(-10,printed+11)]])}`);
S['Canvasser: a card moved here with votes counts, one without does not; Canvasser moving counts itself']=G_(`
  H.reset();noBonus();const c=H.put('Canvasser',0,0);G.president=1;const v=H.put('AI',1,1),w=H.put('AI',1,1);v.votes=3;
  const mv=async(k,d)=>{await H.run(async()=>{removeCard(k);G.districts[d].cards.push(k);movedInPlay(k)},()=>undefined)};
  await mv(v,0);out.push(['3 votes moved in',G.players[0].pop,3]);await mv(w,0);out.push(['none',G.players[0].pop,3]);
  await mv(c,2);out.push(['itself moving',G.players[0].pop,4])`);
S['Canvasser and AI OVERLORDS together end']=G_(`
  H.reset();G.president=1;H.put('AI OVERLORDS',0,0);H.put('Canvasser',1,0);const a=H.put('Protestor',1,0);
  const r=await H.run(async()=>{addVotes(a,2)},p=>p.kind==='district'?{D:0}:p.t==='target'?a:/Not now/);out.push(['no error',r.err,null],['AI',ais(1).length>=2,true],['bounded',ais().length<31,true])`);
(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  for(const [name,fn] of Object.entries(S)){
    if(process.env.FIXK&&!name.includes(process.env.FIXK))continue;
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
  console.log(`fixes-k: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
