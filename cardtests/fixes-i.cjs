#!/usr/bin/env node
// A corporation counts as the type of its District's policy, so it gets what cards grant to that type (Dove, Student Activist, Post Birth Abortion).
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
S['not a card: your corporation does not satisfy UFC Announcer']=F(`
  H.reset();H.policy(/Classified cards played here/,0);const u=H.put('UFC Announcer',0,0);corp();
  const r=await H.run(H.act(u),()=>undefined);out.push(['no error',r.err,null],['no new corporation',G.districts[0].corps.length,1])`);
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
