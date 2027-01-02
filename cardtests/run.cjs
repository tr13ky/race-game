#!/usr/bin/env node
// Per-card behaviour tests for RACE.  Usage: node run.cjs <codeDir> [--out results.json] [--only "Card A,Card B"] [--verbose]
// <codeDir> holds core.js engine.js ai.js net.js rl.js data/ (cards/ icons/ are symlinked).  Does not modify <codeDir>.
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const {install}=require('./adapter.cjs');
const args=process.argv.slice(2);
const codeDir=path.resolve(args.find(a=>!a.startsWith('--')&&args[args.indexOf(a)-1]!=='--out'&&args[args.indexOf(a)-1]!=='--only')||'');
const arg=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null};
const outFile=arg('--out'),only=arg('--only')?arg('--only').split(','):null,verbose=args.includes('--verbose');
if(!fs.existsSync(path.join(codeDir,"core.js"))){console.error('usage: run.cjs <codeDir> [--out file.json]');process.exit(2)}
const CASES=require('./cases.cjs');
const OWN=['fixes-a.cjs','fixes-e.cjs','fixes-h.cjs','fixes-i.cjs','fixes-j.cjs','fixes-k.cjs']; // need the real prompts, so they are their own runners (started at the end of a full run)
for(const f of fs.readdirSync(__dirname).filter(f=>/^fixes-\w+\.cjs$/.test(f)&&!OWN.includes(f)).sort())for(const [n,v] of Object.entries(require('./'+f))){const b=CASES[n];CASES[n]=[].concat((b&&(b.cases||(b.skip||b.manualOnly?[]:b)))||[],v.cases||v)} // regression cases added with fixes
const CASE_TIMEOUT=7000;

// ---- build temp test dir ----
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cardtests-'));
for(const f of ['engine.js','ai.js','net.js','rl.js'])if(fs.existsSync(path.join(codeDir,f)))fs.copyFileSync(path.join(codeDir,f),path.join(tmp,f));
fs.cpSync(path.join(codeDir,'data'),path.join(tmp,'data'),{recursive:true});
fs.copyFileSync(path.join(codeDir,'core.js'),path.join(tmp,'core.js'));fs.writeFileSync(path.join(tmp,'race-prototype.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(codeDir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(codeDir,d)))fs.symlinkSync(path.join(codeDir,d),path.join(tmp,d),'junction');

// ---- expectation checking (done in node on JSON snapshots) ----
const num=(v)=>typeof v==='number';
function getPath(o,p){return p.split('.').reduce((a,k)=>a==null?undefined:a[k],o)}
function cnt(v){return Array.isArray(v)?v.length:v}
function cmpDelta(label,b,a,want,out){ // want: number = delta, '=n' = absolute
  if(typeof want==='string'&&want[0]==='='){const w=JSON.parse(want.slice(1));if(a!==w)out.push(`${label}: expected ${JSON.stringify(w)}, got ${JSON.stringify(a)}`);return}
  if(a-b!==want)out.push(`${label}: expected change ${want>0?'+':''}${want} (from ${b}), got ${a-b>0?'+':''}${a-b} (now ${a})`);
}
function check(c,r,subj){
  const out=[],B=r.before,A_=r.after,tag=t=>t==='S'?subj:t;
  const e=c.expect||{};
  for(const [k,want] of Object.entries(e.d||{})){const b=cnt(getPath(B,k)),a=cnt(getPath(A_,k));if(b===undefined||a===undefined){out.push(`d.${k}: unknown path`);continue}cmpDelta(k,b,a,want,out)}
  for(const [t,want] of Object.entries(e.loc||{})){const x=A_.cards[tag(t)];const ok=Array.isArray(want)?want:[want];if(!x||!ok.includes(x.loc))out.push(`${t} location: expected ${ok.join(' or ')}, got ${x?x.loc:'(missing)'}`)}
  for(const [t,props] of Object.entries(e.card||{})){const x=A_.cards[tag(t)],y=B.cards[tag(t)];if(!x){out.push(`${t}: card missing`);continue}
    for(const [k,w] of Object.entries(props)){
      if(['atk','votes','votesOn','entX','atkMod'].includes(k)&&(num(w)||(typeof w==='string'&&w[0]==='='))){
        if(x[k]==null){out.push(`${t}.${k}: not available (card not in play?) loc=${x.loc}`);continue}
        cmpDelta(`${t}.${k}`,y[k]||0,x[k],w,out)}
      else if(k==='fac'){if(!(x.fac||[]).includes(w))out.push(`${t} should be ${w}; factions now ${JSON.stringify(x.fac)}`)}
      else if(x[k]!==w)out.push(`${t}.${k}: expected ${JSON.stringify(w)}, got ${JSON.stringify(x[k])}`)}}
  for(const [k,w] of Object.entries(e.eq||{})){const a=getPath(A_,k);if(JSON.stringify(a)!==JSON.stringify(w))out.push(`${k}: expected ${JSON.stringify(w)}, got ${JSON.stringify(a)}`)}
  for(const [k,w] of Object.entries(e.same||{})){}
  for(const k of e.same||[]){const b=JSON.stringify(getPath(B,k)),a=JSON.stringify(getPath(A_,k));if(a!==b)out.push(`${k}: expected unchanged (${b}), got ${a}`)}
  for(const [k,w] of Object.entries(e.probe||{})){const a=A_.probe[k];if(JSON.stringify(a)!==JSON.stringify(w))out.push(`probe ${k}: expected ${JSON.stringify(w)}, got ${JSON.stringify(a)}`)}
  for(const [d,w] of Object.entries(e.corps||{})){const a=A_[d].corps.map(k=>k.o).sort().join(',');if(a!==w.slice().sort().join(','))out.push(`${d} corporations: expected [${w}], got [${a}]`)}
  for(const [d,w] of Object.entries(e.ctl||{})){if(A_[d].ctl!==w)out.push(`${d} controller: expected ${w}, got ${A_[d].ctl}`)}
  for(const [lab,fn] of e.check||[]){try{if(!fn(A_,B,r))out.push('check failed: '+lab)}catch(x){out.push(`check "${lab}" threw ${x.message}`)}}
  return out;
}

(async()=>{
  const browser=await chromium.launch({args:['--allow-file-access-from-files']});
  let page,jsErrors=[];
  const mkPage=async()=>{
    if(page)try{await Promise.race([page.close(),new Promise(r=>setTimeout(r,3000))])}catch(e){}
    page=await browser.newPage({viewport:{width:1200,height:800}});
    page.on('pageerror',e=>jsErrors.push(String(e.message).slice(0,200)));
    await page.addInitScript(()=>{let s=12345;window.__seed=n=>{s=n>>>0};Math.random=function(){s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}});
    await page.goto('file://'+path.join(tmp,'race-prototype.html'));
    await page.waitForFunction(()=>typeof newGame==='function'&&typeof mk==='function',null,{timeout:30000});
    await page.evaluate(`(${install})()`);
  };
  await mkPage();
  const ruleCards=await page.evaluate(()=>A.listRuleCards());
  const names=[...new Set([...ruleCards,...Object.keys(CASES)])].sort();
  const results={codeDir,date:new Date().toISOString(),cards:{}};
  for(const name of names){
    if(only&&!only.includes(name))continue;
    const def_=CASES[name];
    if(!ruleCards.includes(name)&&!def_){continue}
    const res={status:'skipped',cases:[]};results.cards[name]=res;
    if(!def_){res.reason='no test case written (card has rules)';continue}
    if(def_.skip){res.reason=def_.skip;continue}
    if(def_.manualOnly){res.status='manual';res.reason=def_.manualOnly;continue}
    const list=Array.isArray(def_)?def_:def_.cases||[def_];
    for(const c of list){
      const subj=c.subject===false?null:(c.subject||name);const cr={name:c.n,manual:!!c.manual,status:'pass',fails:[]};res.cases.push(cr);
      if(c.skip){cr.status='skipped';cr.fails=[c.skip];continue}
      let r;
      jsErrors=[];
      try{r=await Promise.race([page.evaluate(x=>A.runCase(x),{...c,subject:subj,expect:undefined}),new Promise((_,rej)=>setTimeout(()=>rej(new Error('node-timeout')),CASE_TIMEOUT))])}
      catch(e){cr.status='fail';cr.fails=['HANG/CRASH: '+e.message.slice(0,150)];await mkPage();continue}
      if(r.err&&!r.after){cr.status='fail';cr.fails=[r.err];continue}
      const fails=check(c,r,subj);if(!Object.keys(c.expect||{}).length)fails.push('case has no expectations');
      if(r.timeout)fails.unshift('case timed out (ability never finished)');
      if(r.err)fails.unshift('exception: '+r.err);
      if(jsErrors.length)fails.push('page errors: '+jsErrors.slice(0,2).join(' ; '));
      cr.fails=fails;cr.log=(r.after.log||[]).slice().reverse();cr.trace=r.trace;cr.misses=r.misses;cr.leftover=r.leftover;
      if(fails.length)cr.status=c.manual?'manual':'fail';
      if(c.note)cr.note=c.note;
      if(c.manual&&!fails.length)cr.note=(cr.note?cr.note+' ':'')+'(manual rule now automated)';
      if(!verbose&&cr.status==='pass'){delete cr.trace;delete cr.log}
    }
    const st=res.cases.map(c=>c.status);
    res.status=st.includes('fail')?'fail':st.includes('pass')?'pass':st.includes('manual')?'manual':'skipped';
    if(st.includes('manual')&&res.status==='pass')res.partManual=true;
    if(verbose)console.log(res.status.toUpperCase().padEnd(8),name,res.cases.filter(c=>c.fails.length).map(c=>`\n    - ${c.name}: ${c.fails.join('; ')}`).join(''));
  }
  const sum={total:0,pass:0,fail:0,manual:0,skipped:0};
  for(const [n,r] of Object.entries(results.cards)){sum.total++;sum[r.status]++}
  results.summary=sum;
  console.log(`cards: ${sum.total}  pass ${sum.pass}  fail ${sum.fail}  manual ${sum.manual}  skipped ${sum.skipped}`);
  for(const [n,r] of Object.entries(results.cards)){
    if(r.status==='fail')console.log('FAIL   ',n,'-',r.cases.filter(c=>c.status==='fail').map(c=>`[${c.name}] ${c.fails.join('; ')}`).join(' || ').slice(0,300));
  }
  for(const [n,r] of Object.entries(results.cards))if(r.status==='skipped')console.log('SKIPPED',n,'-',r.reason||r.cases.map(c=>c.fails.join(';')).join('|'));
  if(outFile)fs.writeFileSync(outFile,JSON.stringify(results,null,1));
  await browser.close();
  fs.rmSync(tmp,{recursive:true,force:true});
  if(!only)for(const f of OWN){const r=require('child_process').spawnSync(process.execPath,[path.join(__dirname,f),codeDir],{stdio:'inherit'});if(r.status)process.exitCode=1}
})().catch(e=>{console.error(e);process.exit(1)});
