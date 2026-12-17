// Every old action name, run as a single custom-rule step (as a saved localStorage rule would) on both builds with the same seed.
// Usage: node aliases.cjs <dirA> <dirB>  -> reports names whose log/state result differs
const {chromium}=require('/opt/node22/lib/node_modules/playwright');
const EXTRA={shopPile:{n:2,cost:1},playShopTop:{},multiMove:{n:2},killEach:{},killAll:{},killStrongest:{},nameCard:{},revealTop:{},growCorp:{},halfVote:{n:1},holdVotes:{n:1},playAI:{who:'me'},againByPurge:{},noTargetUnits:{},pickDistrict:{},corp:{n:1,where:'here'},buy:{},refresh:{},becomePresident:{},manipulate:{n:1},vp:{n:2},
  cant:{tgt:'self',cant:'targetAny',dur:'turn'},gainFaction:{tgt:'self',gfac:'Fascist'},shuffleIn:{tgt:{kind:'card',where:'any',owner:'me',zones:['discard']},addAI:true},playTop:{who:'me'},playSelf:{},playFromHand:{n:2},purgeSelf:{},stealMoney:{n:1,who:'choose'},stealPop:{n:1,who:'choose'},forEachDistrict:{do:[{a:'money',n:1,who:'me'}]},inThatD:{do:[]},chooseOne:{options:[{label:'a',do:[{a:'money',n:1}]}]},byDistrict:{A:[{a:'money',n:1}],B:[],C:[]},manual:{text:'x'},reveal:{tgt:{kind:'card',where:'any',owner:'any',zones:['hand','classified','play']},to:'me'},destroyCorp:{where:'any',owner:'any'},moveCorp:{where:'any',owner:'any'}};
const NAMES=['target','money','pop','draw','votes','atk','manipulate','corp','playAI','kill','killEach','killAll','killStrongest','purge','play','purgeSelf','purgeTop','purgeHand','discardHand','toZone','move','gainFaction','cant','silence','removeVote','classifyTop','deckToDiscard','playTop','playFromHand','playSelf','buy','refresh','trigAct','trigPE','control','destroyCorp','moveCorp','multiMove','skipDiscard','entrench','unentrench','discardTop','shuffleDeck','discardRandom','stealMoney','stealPop','moveVotes','growCorp','holdVotes','halfVote','becomePresident','untap','shuffleIn','search','massZone','shopPile','playShopTop','nameCard','revealTop','reveal','noTargetUnits','copyCard','vp','chooseOne','forEachDistrict','inThatD','pickDistrict','byDistrict','againByPurge','manual'];
const run=async dir=>{
  const launch=async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.addInitScript(()=>{let s=1;window.__seed=v=>{s=v>>>0};Math.random=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}});
    await p.goto('file://'+dir+'/race-prototype.html');await p.waitForFunction(()=>typeof newGame==='function');return {b,p,errs}};
  let {b,p,errs}=await launch();const res={};
  for(const a of NAMES){
    try{res[a]=await Promise.race([p.evaluate(async ([a,EXTRA])=>{
      const out=[];const logs=out;
      __seed(7);window.loop=async()=>{};
      newGame(['A','B'],false,{ai:[makeAI('medium'),makeAI('medium')],pool:'all',sim:true,onOver:()=>{}});
      const o=window.log;window.log=m=>{logs.push(m);return o(m)};
      try{

      const P=G.players;P.forEach(q=>{drawCards(q,5);q.money=8;q.pop=2});
      const pool=SHOP_POOL.filter(k=>k!=='voter');
      G.districts.forEach((d,di)=>P.forEach(q=>{for(let k=0;k<1+(di%2);k++){const s=mk(pool[(di*7+q.idx*3+k)%pool.length],q.idx);s.faceUp=true;s.votes=1;d.cards.push(s)}}));
      P.forEach(q=>{q.classified.push(mk(pool[5],q.idx));q.discard.push(mk(pool[9],q.idx),mk(pool[12],q.idx))});
      G.districts.forEach((d,i)=>{d.corps.push({owner:i%2,val:2})});
      G.phase='Activate';G.round=1;
      const step={a,...(typeof NEW_STEP!=='undefined'&&NEW_STEP[a]?JSON.parse(JSON.stringify(NEW_STEP[a])):{}),...(EXTRA[a]||{})};
      RULE_OVR['Voter']={abilities:[{on:'activate',do:[step]}]};compileCard('voter');
      const c=mk('voter',0);c.faceUp=true;G.districts[0].cards.push(c);
      await runAbility(c,def(c).rule.abilities[0],P[0]);await flushPending();
      logs.push('STATE '+JSON.stringify([P.map(q=>[q.money,q.pop,q.vp,q.hand.length,q.deck.length,q.discard.length,q.purged.length,q.classified.length]),G.districts.map(d=>d.cards.map(k=>[k.id,k.owner,k.votes,k.atkMod,!!k.silenced,k.entX||0]))]));

      }catch(e){logs.push('EXC '+e.message)}
      window.log=o;return logs},[a,EXTRA]),new Promise(r=>setTimeout(()=>r(['TIMEOUT']),20000))]);
      if(res[a][0]==='TIMEOUT'){console.log('timeout on',a);await b.close();({b,p,errs}=await launch())}
    }catch(e){res[a]=['CRASH '+String(e.message).slice(0,80)];console.log('crash on',a,'in',dir);try{await b.close()}catch(_){}({b,p,errs}=await launch())}
  }
  await b.close();return {res,errs}};
(async()=>{const A=await run(process.argv[2]);const B=process.argv[3]?await run(process.argv[3]):A;let diff=0;
  for(const k of Object.keys(A.res)){if(JSON.stringify(A.res[k])!==JSON.stringify(B.res[k])){diff++;console.log('DIFF',k);const x=A.res[k],y=B.res[k];let i=0;while(i<x.length&&x[i]===y[i])i++;console.log('   A:',String(x[i]).slice(0,200));console.log('   B:',String(y[i]).slice(0,200))}}
  console.log(`${Object.keys(A.res).length} action names; ${diff} differ; exceptions A:${Object.values(A.res).filter(l=>l.some(m=>/^EXC/.test(m))).length} B:${Object.values(B.res).filter(l=>l.some(m=>/^EXC/.test(m))).length}; page errors ${A.errs.length}/${B.errs.length}`)})();
