#!/usr/bin/env node
// Round 2 card changes: Space Laser, Deepfake, Foreign AIds, Q, Prophecy, Moon, Panther, Antifa, retired cards.
// Usage: node cardtests/fixes-j.cjs <codeDir>   (real prompts, like fixes-h.cjs; FIXJ=text runs only the cases whose name contains it)
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fixesj-'));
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
S['Space Laser: two different modes, targets chosen up front']=F(`
  H.reset();const sl=H.put('Space Laser',0),a=H.put('Voter',1),b=H.put('Protestor',1);
  const r=await H.run(H.act(sl),script(/^Move/,a,1,/Classify/,b));
  out.push(['no error',r.err,null],['moved',G.districts[1].cards.includes(a),true],['classified',G.players[1].classified.includes(b),true],
    ['both modes asked before anything happened',H.asked(r,/choose mode/),2])`);
S['Space Laser: move then classify the same card']=F(`
  H.reset();const sl=H.put('Space Laser',0),a=H.put('Voter',1);
  const r=await H.run(H.act(sl),script(/^Move/,a,1,/Classify/,a));
  out.push(['no error',r.err,null],['classified after moving',G.players[1].classified.includes(a),true])`);
S['Space Laser: a card put on the deck by the first mode is gone for the second']=F(`
  H.reset();const sl=H.put('Space Laser',0),a=H.put('Voter',1);
  const r=await H.run(H.act(sl),script(/Top of/,a,/Classify/,a));
  out.push(['no error',r.err,null],['on top',G.players[1].deck[G.players[1].deck.length-1]===a,true],['not classified',G.players[1].classified.length,0],['logged',H.logged(/moved before/),true])`);
S['Space Laser: a bot uses it']=F(`
  H.reset(2,[0,1]);G.players[0].ai=makeAI('hard');const sl=H.put('Space Laser',0);H.put('Voter',1);H.put('Protestor',1);
  const r=await H.run(H.act(sl),()=>undefined);out.push(['no error',r.err,null],['used',!!sl.activated,true],['two modes',G.log.length>0,true])`);
S['Deepfake: every Parasite has all types and copies a non-Parasite Activate, an opponent\'s too']=F(`
  H.reset();const df=H.put('Deepfake',0),par=H.put('AI',1),ff=H.put('Fast Food',0);
  out.push(['opponent Parasite has all types',factionsOf(par).length,ALL_TYPES.length],['granted',grantedActs(factionsOf(par),par).length,1],['non-Parasite unchanged',factionsOf(ff).includes('Parasite'),false]);
  G.ui={mode:'activate',p:1};G.viewer=1;
  const seen=[];const r=await H.run(()=>applyTool(par,'grant:0'),q=>{if(q.t==='target'){seen.push([...G.target.ok].map(u=>findCard(u).id));return ff}return /Pass/});
  out.push(['no error',r.err,null],['corp made',G.districts[0].corps.length,1],['it is the Parasite controller\\'s',G.districts[0].corps[0]&&G.districts[0].corps[0].owner,1],
    ['the copied card stays unused',!!ff.activated,false],['the Parasite is used',!!par.activated,true],['only non-Parasites offered',seen[0],[ff.id]])`);
S['Deepfake: it is a Parasite itself; silenced it grants nothing; no recursion']=F(`
  H.reset();const df=H.put('Deepfake',0),par=H.put('AI',0),sab=H.put('State-Assigned Body',0),ffg=H.put('AI Polycule',0);
  out.push(['Deepfake may use it',grantedActs(factionsOf(df),df).length,1],['types of the all-types card',factionsOf(sab).length,ALL_TYPES.length]);
  df.silenced=true;out.push(['silenced: AI is itself again',factionsOf(par).length<ALL_TYPES.length,true],['silenced: no grant',grantedActs(factionsOf(par),par).length,0])`);
S['Foreign AIds: at Clean up and on buy']=F(`
  H.reset();const h=H.zone('Foreign AIds',0,'hand');let r=await H.run(async()=>{await discardFromHand(h)},script({seat:1},0));
  out.push(['no error',r.err,null],['from hand: opponent plays an AI',allInPlay().filter(c=>c.id===TOKEN_ID&&c.owner===1).length,1]);
  H.reset();const c=H.put('Foreign AIds',0);r=await H.run(async()=>{discardCard(c)},script({seat:1},0));
  out.push(['no error',r.err,null],['from play',allInPlay().filter(c=>c.id===TOKEN_ID).length,1]);
  H.reset();G.players[0].money=9;G.shop=[id('Foreign AIds')];r=await H.run(()=>buyCard(G.players[0],0),script({seat:0},0));
  out.push(['no error',r.err,null],['bought into discard',G.players[0].discard.length,1],['on buy',allInPlay().filter(c=>c.id===TOKEN_ID).length,1])`);
S['Q: a Classified card played here, and a Conspiracy activated here']=F(`
  H.reset();const q=H.put('Q',0,0),v=H.put('Voter',0,1),k=H.zone('Voter',1,'classified');
  let r=await H.run(()=>playClassified(G.players[1],k,0),script(v));
  out.push(['no error',r.err,null],['classified played here: +2',v.atkMod,2]);
  const k2=H.zone('Voter',1,'classified');r=await H.run(()=>playClassified(G.players[1],k2,2),()=>undefined);out.push(['not elsewhere',v.atkMod,2]);
  const m=H.put('Moon',0,0);m.__actPick=0;G.players[0].deck=[mk(id('Voter'),0)];r=await H.run(H.act(m),p=>p.t==='target'?v:/Keep|Done|Confirm|OK/i);
  out.push(['Conspiracy activated here: +2 more',v.atkMod,4])`);
for(const [n,vp] of [[0,0],[1,1],[3,3]])S['Prophecy: '+n+' Districts with exactly 3 units']=F(`
  H.reset();const c=H.put('Prophecy',0,0);for(let d=0;d<3;d++){const want=d<${n}?3:1;while(G.districts[d].cards.filter(isUnit).length<want)H.put('Voter',d%2,d)}
  const r=await H.run(H.act(c),()=>undefined);out.push(['no error',r.err,null],['VP',G.players[0].vp,${vp}])`);
S['Moon: both Activates each turn']=F(`
  H.reset();const m=H.put('Moon',0);G.players[0].deck=[mk(id('Voter'),0)];H.zone('Protestor',0,'hand');
  G.ui={mode:'activate',p:0};out.push(['two Activates',actEntries(m,true).length,2]);
  const pr=G.players[0].hand[0];m.__actPick=1;let r=await H.run(H.act(m),p=>/Activate it now/.test(p.title)?/Not now/:p.kind==='district'?{D:1}:p.t==='target'?pr:/Protestor/);
  out.push(['no error',r.err,null],['played from hand',G.players[0].hand.length,0],['manipulate still open',actEntries(m,true).map(e=>!!e.used),[false,true]])`);
S['Panther: not targetable by opponents, targetable by its owner and outside play, no prompt']=F(`
  H.reset();const p=H.put('Panther',0),mine=H.put('Assassinate',0),theirs=H.put('Assassinate',1),h=H.zone('Panther',0,'discard');
  const can=(who,c)=>tgtFilter({p:G.players[who],card:who?theirs:mine,d:0,vars:{}},{kind:'card',where:'any',owner:'any',anyZone:true})(c);
  out.push(['opponent cannot',can(1,p),false],['owner can',can(0,p),true],['in a discard pile an opponent can',can(1,h),true]);
  H.reset();const x=H.zone('Panther',0,'hand');const r=await H.run(()=>moveTo(x,'play'),()=>0);out.push(['nothing asked',H.asked(r,/Panther:/),0],['protected',hasCant(x,'targetOpp'),true])`);
S['Antifa: discard unless you control the District']=F(`
  H.reset();const a=H.put('Antifa',0),big=H.put('Voter',1);big.atkMod=9;G.players[0].deck=[mk(id('Voter'),0)];const k=H.zone('Protestor',0,'hand');
  let r=await H.run(H.act(a),p=>{out.push(['the discard is required',G.target?!!G.target.optional:p.buttons.includes('None'),false]);return p.t==='target'?k:/Protestor/});
  out.push(['no error',r.err,null],['drew and discarded',[G.players[0].hand.length,G.players[0].discard.includes(k)],[1,true]]);
  H.reset();const b=H.put('Antifa',0);G.players[0].deck=[mk(id('Voter'),0)];r=await H.run(H.act(b),()=>undefined);
  out.push(['in control: just draws',[r.err,G.players[0].hand.length,G.players[0].discard.length],[null,1,0]])`);
S['Retired cards: out of the game, still defined']=F(`
  const gone=['Deep State','Weather','Think Tank','Russian Bot FARM','Trading Card Scalper','Macro Plastics','Vampiric Recycler','Fast Food','Paranoia','Resentment'].map(n=>n==='Russian Bot FARM'?'russain-bot-farm':slug(n));
  H.reset();out.push(['flagged',gone.filter(k=>!(CARDS[k]&&CARDS[k].retired)),[]],['not in SHOP_POOL',gone.filter(k=>SHOP_POOL.includes(k)),[]],['not in ALL_IDS',gone.filter(k=>ALL_IDS.includes(k)),[]],
    ['mk works',gone.map(k=>def(mk(k,0)).name).length,10],['renamed cards keep their ids',[CARDS.brat.name,CARDS['foreign-aid'].name,CARDS['red-40'].name,slug('Russian Bot'),slug('Foreign AIds'),slug('Macro Plastics Holding Red-40')],['Russian Bot','Foreign AIds','Macro Plastics Holding Red-40','brat','foreign-aid','red-40']]);
  const w=H.put('Weather',0);G.players[0].deck=[mk(id('Voter'),0),mk(id('Voter'),0),mk(id('Voter'),0),mk(id('Voter'),0)];const r=await H.run(H.act(w),()=>/Keep|Done|Confirm|OK/i);out.push(['an old card still runs',[r.err,G.players[0].hand.length],[null,1]])`);
(async()=>{
  const b=await chromium.launch({args:['--allow-file-access-from-files']});let pass=0,fail=0;
  for(const [name,fn] of Object.entries(S)){
    if(process.env.FIXJ&&!name.includes(process.env.FIXJ))continue;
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
  console.log(`fixes-j: ${pass} pass, ${fail} fail`);process.exit(fail?1:0);
})();
