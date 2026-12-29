#!/usr/bin/env node
// Campaign ("Presidents", campaign.js): setup from a resolved cfg, feature flags, the fixed shop, carry-over, the end of the election,
// search clones, random slots, and every shipped round played to the end by bots. Usage: node cardtests/campaign.cjs <codeDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'camptest-'));
fs.writeFileSync(path.join(tmp,'p.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir,{base:true}));
// the ten rounds played by bots below: a kept list, not whatever rounds.json holds today
const roundsFile=path.join(dir,'ui','tests','campaign-v1.json');
const rounds=fs.existsSync(roundsFile)?JSON.parse(fs.readFileSync(roundsFile,'utf8')):null;

async function tests(rounds){
  const out=[];const T=(name,ok,extra)=>(window.TRACE&&console.log((ok?'ok ':'no ')+name+(ok?'':' '+JSON.stringify(extra).slice(0,900))),out).push({name,ok:!!ok,extra:ok?'':JSON.stringify(extra===undefined?null:extra)});
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const realLoop=loop;
  const base={round:'t',features:{},playerDeck:['protestor','voter','voter','militia','intern'].map((id,i)=>({id,tag:i+1})),purged:[{id:'hoa',tag:9}],money:4,
    oppDeck:['protestor','voter','militia','militia'],policies:[22,null,5],shop:[{id:'intern',price:2},{id:'silence',price:3},{id:'intern',price:5},{id:'patriots',price:20}],first:0};
  // a campaign game that stands still (no turn loop), to poke at
  const start=(over={},extra={})=>{window.loop=async()=>{};{const m=document.getElementById('modal');m.hidden=true;m.innerHTML=''}const cfg=JSON.parse(JSON.stringify({...base,...over}));
    newGame(['Me','President'],false,{ai:[null,makeAI('easy')],vp:7,campaign:cfg,sim:false,...extra});return cfg};
  const ids=l=>l.map(c=>c.id).sort().join();
  const click=async re=>{for(let i=0;i<50;i++){const m=document.getElementById('modal');if(!m.hidden){const b=[...m.querySelectorAll('.opts button')];const x=b.find(x=>re.test(x.textContent));if(x){x.click();return b.map(x=>x.textContent)}return b.map(x=>x.textContent)}await sleep(10)}return null};

  // ---- Militia ----
  const M=CARDS.militia;
  T('militia: 2 attack, -1 popularity, Citizen, cost 0, no ability',M&&M.atk===2&&M.pop===-1&&M.cost===0&&M.factions.join()==='Citizen'&&!M.rule.abilities.length&&M.status==='auto'&&M.img==='cards/militia.webp',M);
  T('militia: in no starter deck, shop pool, sandbox list, net card table or random pool',![STARTER,SHOP_POOL,ALL_IDS,rlCardList(),campaignPool({}),campaignPool({cost:0})].some(l=>l.includes('militia')));
  window.loop=async()=>{};newGame(['A','B'],false,{ai:[]});
  T('normal game: no campaign state, normal money, 5 starting cards of the usual kind',!G.campaign&&!Object.getOwnPropertyDescriptor(G.players[0],'money').get&&ids(G.players[0].deck)===[...STARTER].sort().join()&&G.shop.length===4);

  // ---- setup ----
  const cfg0=start();const [me,opp]=G.players;
  T('setup: decks, purge pile and money come from cfg',ids(me.deck)==='intern,militia,protestor,voter,voter'&&ids(me.purged)==='hoa'&&me.money===4&&opp.money===0&&ids(opp.deck)==='militia,militia,protestor,voter'&&!me.hand.length,[ids(me.deck),me.money]);
  T('setup: player cards are tagged, the president\'s are not',me.deck.every(c=>c.camp!=null)&&me.purged[0].camp===9&&opp.deck.every(c=>c.camp==null)&&G.campaign.nextTag===10);
  T('setup: preset policy only, shop-holding policies dropped',G.districts.map(d=>d.policy.id).join()==='22,0,0'&&!G.policyDeck.some(p=>[5,6,22].includes(p.id))&&G.policyDeck.length===25,[G.districts.map(d=>d.policy.id),G.policyDeck.length]);
  T('setup: fixed shop, first President, VP',G.shop.join()==='intern,silence,intern,patriots'&&G.campaign.slots.length===4&&G.president===0&&G.seat===0&&G.vpWin===7&&!G.shopDeck.length);
  T('setup: cfg is not changed',JSON.stringify(cfg0)===JSON.stringify({...base}));
  start({first:null});T('setup: first null picks a President',G.president===0||G.president===1);

  // ---- money off ----
  start({features:{money:false,shop:false,classified:false,policies:false,overthrow:false}});{const p=G.players[0];
    p.money=5;p.money+=3;give(p,{money:2});T('money off: nobody has or gains money',p.money===0&&G.players[1].money===0);
    const d=mk('dark-money',0);d.faceUp=true;G.districts[0].cards.push(d);await def(d).act({p,card:d,d:0});await sleep(20);
    if(!document.getElementById('modal').hidden)await click(/Me/);await sleep(20);
    T('money off: a money ability gives nothing',G.players.every(q=>q.money===0));
    await sellYield(p,{idx:0,name:'x',policy:POLICIES.find(q=>q.id===1)},1,true);T('money off: corporations give no money',p.money===0);
    G.log=[];p.hand=[mk('voter',0),mk('voter',0)];G.districts.forEach(d=>d.cards=[]);
    for(const c of [...p.hand]){p.money+=1;await discardFromHand(c)}T('money off: end of round money stays 0',p.money===0);
    T('money off: carried money is kept for later rounds',campaignResult(G).money===4);
    // shop off
    await buyPhase();T('shop off: no shop and no buy phase',!G.shop.length&&!G.campaign.slots.length&&!$('#shopDrawer').classList.contains('open')&&G.ui.mode!=='buy');
    // classified off
    const v=mk('voter',0);p.hand=[v];G.ui={mode:'lay',p:0,sel:v.uid,classifiedPlayed:false};layTo('classified');
    T('classified off: a card cannot be laid there',p.classified.length===0&&p.hand.includes(v));
    await movePile({p,card:G.districts[0].cards[0]||v,d:0},{from:'top',to:'classified',n:1});
    T('classified off: effects cannot classify either',clsMax(p)===0&&p.classified.length===0&&G.players[1].classified.length===0&&hasCant(v,'classify'));
    T('classified off: a card on the table is not sent there',!(await sendTo({p,card:v,d:-1},v,'classified'))&&!p.classified.length);
    const o=G.players[1];o.hand=['silence','assassinate','protestor','voter','militia'].map(id=>mk(id,1));G.ui={mode:'lay',p:1,sel:null,classifiedPlayed:false};
    for(let i=0;i<5;i++){G.ui.classifiedPlayed=false;await aiLay(o)}T('classified off: bots never use it',o.classified.length===0,o.classified.length);
    // policies off
    const before=G.districts.map(d=>d.policy.id).join();await offerPolicy(p,0);await offerPolicy(G.players[1],null);
    T('policies off: winners draw none, the preset ones stay',G.districts.map(d=>d.policy.id).join()===before&&before==='22,0,0'&&!G.policyDiscard.length);
    // overthrow off
    G.districts.forEach((d,i)=>{const c=mk('militia',0);c.faceUp=true;d.cards=[c]});
    T('overthrow off: nobody can',!wouldOverthrow(p)&&!canOverthrow(p));
  }
  start();G.districts.forEach(d=>{const c=mk('militia',0);c.faceUp=true;d.cards=[c]});
  T('overthrow on: as in a normal game',wouldOverthrow(G.players[0]));
  {const p=G.players[1];const before=G.policyDeck.length;await offerPolicy(p,1);T('policies on: a winner draws from the deck',G.policyDeck.length===before-1,[before,G.policyDeck.length])}

  // ---- popularity off ----
  start({features:{popularity:false,money:false,shop:false,classified:false,policies:false,overthrow:false},policies:[null,null,null]});{const [p,o]=G.players;
    for(const q of G.players){addPop(q,5);popSettle();addPop(q,-20);popSettle()}
    T('popularity off: it never changes, no bonus, no -10 lock',G.players.every(q=>q.pop===0&&!q.net&&!q.upHit&&!q.downHit&&!q.hit10&&!votesLocked(q))&&!G.popQ.length,G.players.map(q=>[q.pop,q.net,q.upHit,q.downHit,q.hit10]));
    for(const [q,id] of [[p,'voter'],[p,'voter'],[p,'protestor'],[o,'militia'],[o,'militia'],[o,'militia']]){const c=mk(id,q.idx);c.faceUp=false;G.districts[0].cards.push(c)}
    revealAll();popSettle();
    T('popularity off: cards revealed move nobody, either side',G.players.every(q=>q.pop===0&&!q.upHit&&!q.downHit)&&!G.popQ.length,G.players.map(q=>q.pop));
    give(o,{pop:4});T('popularity off: a gain gives nothing',o.pop===0);
    const s=cloneSearchState(G);_withSimState(s,()=>{addPop(s.players[0],4);_simSyncPopSettle()});T('popularity off: holds in rollouts',s.players[0].pop===0&&!s.players[0].upHit)}
  start({features:{}});{const p=G.players[0];addPop(p,3);T('popularity is on when the flag is missing',G.campaign.features.popularity===true&&p.pop===3&&p.popDirty)}
  window.loop=async()=>{};newGame(['A','B'],false,{ai:[]});addPop(G.players[0],2);T('popularity: a normal game is unchanged',G.players[0].pop===2);

  // ---- the shop ----
  start({money:30});{const p=G.players[0],o=G.players[1];
    T('price: each slot has its own',shopCost('intern',0)===2&&shopCost('intern',2)===5&&shopCost('silence',1)===3&&shopCost('silence')===3);
    refillShop();fillSlots();T('shop: no refill',G.shop.join()==='intern,silence,intern,patriots');
    await buyCard(p,2);
    T('buy: pays the campaign price, marks that slot Sold, no holes',p.money===25&&G.shop.join()==='intern,silence,patriots'&&G.campaign.slots.map(s=>s.sold).join()==='false,false,true,false'&&G.shop.every(Boolean),[p.money,G.shop]);
    const got=[...p.deck,...p.discard].filter(c=>c.id==='intern'&&c.camp===10);T('buy: the card gets a new tag',got.length===1);
    renderShop();T('shop view: Sold slot keeps its place',$('#shopGrid').children.length===4&&$('#shopGrid').children[2].textContent.includes('Sold')&&$('#shopGrid').children[3].textContent.includes('$20'),$('#shopGrid').textContent);
    p.money=2;T('buy: too expensive is refused',!(await buyCard(p,1))&&p.money===2&&G.shop.length===3);
    o.money=50;T('buy: the president never buys',!(await buyCard(o,0))&&G.shop.length===3&&o.money===50);
    p.money=0;await buyPhase();T('buy phase: the president is skipped',G.shop.length===3&&!o.discard.length&&o.money===50);
    T('bull: no shop refresh',!canRefreshShop(p)&&!shopRefreshCard(p));
    await PRIM.refresh.run({p,card:p.deck[0],d:-1},{});T('refresh: does nothing',G.shop.join()==='intern,silence,patriots');
    // Intern's choice
    const opts=CARDS.intern.rule.abilities.flatMap(a=>a.do).find(s=>s.a==='chooseOne').options;
    const names=q=>campaignOptions(q,opts).map(i=>opts[i].label.split(' ')[0]).join();
    p.money=10;T('intern: no Refresh',names(p)==='Gain,Buy',names(p));
    p.money=0;T('intern: Buy only when something is affordable',names(p)==='Gain',names(p));
    o.money=50;T('intern: the president cannot Buy',names(o)==='Gain',names(o));
    G.pending=[];p.money=10;const it=mk('intern',0);p.hand=[it];discardCard(it);const run=flushPending();const shown=await click(/Gain/);await run;
    T('intern: the real prompt offers Gain and Buy',shown&&shown.length===2&&p.money===11,[shown,p.money]);
    // an effect takes a card from the shop and plays it: Sold; gives it back: unsold
    const x={p,card:p.deck[0],d:-1};G.ui={mode:'activate',p:0};
    let over=false;const pr=PILE['shop>play'].run(x,{pile:'choose'},p).then(()=>over=true);await click(/Silence/);
    for(let i=0;i<100&&!over;i++){await sleep(20);if(G.target){const t=G.target;if(t.kind==='district')pickTarget(0);else pickTarget(null)}else if(!$('#modal').hidden)await click(/Play in Capital|Not now|Skip|None|^No$/)}
    T('effect plays a shop card: finishes',over,[$('#modal').textContent,G.target&&G.target.title]);
    const played=G.districts.flatMap(d=>d.cards).find(c=>c.id==='silence');
    T('effect takes a shop card: counts as sold and is kept',G.shop.join()==='intern,patriots'&&played&&played.camp!=null&&campaignResult(G).deck.some(e=>e.tag===played.camp),[G.shop,!!played]);
    const taken=mk('patriots',0);campaignTake(1);campaignTag(taken,p);campaignShopBack('patriots',taken);
    T('effect gives a shop card back: unsold, not kept',G.shop.join()==='intern,patriots'&&taken.camp==null&&campaignResult(G).deck.length+campaignResult(G).purged.length===8&&!campaignResult(G).deck.some(e=>e.id==='patriots'),[G.shop,campaignResult(G)]);
  }
  start({features:{money:false}});{const p=G.players[0],o=CARDS.intern.rule.abilities.flatMap(a=>a.do).find(s=>s.a==='chooseOne').options;
    T('intern, money off: no money option, nothing to buy with',!campaignOptions(p,o).length,campaignOptions(p,o))}

  // ---- carry-over ----
  start();{const [me,o]=G.players;const c=id=>me.deck.find(x=>x.id===id)||me.hand.find(x=>x.id===id);
    const take=id=>{const k=c(id);removeCard(k);return k};
    const pr=take('protestor');pr.owner=1;G.districts[0].cards.push(pr);             // the president controls it
    const v1=take('voter');v1.owner=1;o.purged.push(v1);                             // ...and purged this one
    const mil=take('militia');mil.owner=1;o.deck.push(mil);                          // ...and keeps this one in his deck
    const it=take('intern');G.limbo=[it];
    const tok=mk(TOKEN_ID,0);me.hand.push(tok);const copy=mk('voter',0);me.discard.push(copy);
    const theirs=o.deck.find(x=>x.id==='voter');o.deck.splice(o.deck.indexOf(theirs),1);theirs.owner=0;me.hand.push(theirs);
    me.money=7;G.over=true;G.winner=0;const r=campaignResult(G);G.limbo=[];
    const f=l=>l.map(e=>e.id+':'+e.tag).sort().join();
    T('result: every tagged card comes home, purge piles win, the rest is dropped',r.won&&r.money===7&&f(r.purged)==='hoa:9,voter:'+v1.camp&&r.deck.length===4&&r.deck.map(e=>e.id).sort().join()==='intern,militia,protestor,voter',r);
    const next=campaignConfig({id:'n',features:{},deck:['voter'],policies:[null,null,null],shop:[],first:null},{deck:r.deck,purged:r.purged,money:r.money},{pick:'silence'});
    T('next round: carried deck, purge and money, the pick gets a new tag',next.playerDeck.length===5&&next.purged.length===2&&next.money===7&&new Set([...next.playerDeck,...next.purged].map(e=>e.tag)).size===7,next);
  }

  // ---- the end of the election ----
  const ending=async(fn)=>{let res=null,calls=0,onOver=0,order=[];start({},{onEnd:r=>{res=r;calls++;order.push('end')},onOver:()=>{onOver++;order.push('over')}});await fn();await sleep(80);
    return {res,calls,onOver,order:order.join(),modal:!$('#modal').hidden,over:G&&G.over,winner:G&&G.winner,game:!!G}};
  let e=await ending(async()=>{await gameWon(G.players[0])});
  T('win: onOver then onEnd once, won, no modal, no main menu',e.res&&e.res.won&&e.calls===1&&e.order==='over,end'&&!e.modal&&e.over&&e.game&&e.winner===0,e);
  e=await ending(async()=>{await gameWon(G.players[1]);await gameWon(G.players[1])});
  T('loss: won is false, result delivered once',e.res&&!e.res.won&&e.calls===1&&e.res.deck.length===5,e);
  e=await ending(async()=>{G.losing=[0];G.abDepth=0;await endIfLost()});
  T('a "you lose" effect is a loss',e.res&&!e.res.won&&e.calls===1&&!e.modal,e);
  if(!$('#gmenu')){const m=document.createElement('div');m.id='gmenu';document.body.append(m)}
  e=await ending(async()=>{const p=menuGo('concede');await click(/Yes/);await p});
  T('concede: a loss',e.res&&!e.res.won&&e.calls===1&&e.winner===1&&!e.modal,e);
  e=await ending(async()=>{G.districts.forEach(d=>{const c=mk('militia',1);c.faceUp=true;d.cards=[c]});G.players[1].vp=6;G.players[0].vp=0;G.ui={mode:'idle'};
    const c=mk('voter',1);c.faceUp=true;c.votes=30;G.districts[0].cards.push(c);const ch=window.step;window.step=async(m,p,d)=>m==='vote'?{cand:p.idx,amt:d.fist,locs:[],store:0}:ch(m,p,d);
    try{await election()}finally{window.step=ch}});
  T('the president overthrowing and reaching the VP is an ordinary loss',e.res&&!e.res.won&&e.winner===1,e);

  // ---- search clones ----
  start();{const real=JSON.stringify(G.campaign),s=cloneSearchState(G);
    T('clone: keeps flags and its own shop slots',s.campaign&&s.campaign.slots!==G.campaign.slots&&s.campaign.slots.length===4&&s.campaign.features.money);
    _withSimState(s,()=>{s.players[0].money=30;s.players[1].money=30;_simBuyStep(null)});
    T('clone: simulated buys sell only the copy\'s slots, never for the president',JSON.stringify(G.campaign)===real&&s.players[1].money===30&&s.shop.length<4&&G.shop.length===4,[s.shop,s.players[1].money]);
    start({features:{money:false,shop:false,classified:false,policies:false,overthrow:false}});const s2=cloneSearchState(G);
    _withSimState(s2,()=>{s2.districts.forEach(d=>{const c=mk('militia',0);c.faceUp=true;d.cards=[c]});s2.players[0].votes=0;T('clone: features hold in rollouts',!wouldOverthrow(s2.players[0])&&clsMax(s2.players[0])===0)});
    let ok=true;try{JSON.stringify(G);structuredClone(G.campaign)}catch(x){ok=String(x)}T('campaign state is plain data',ok===true,ok);
  }

  // ---- the turn limit: win by the end of turn N ----
  {window.loop=realLoop;
    // playRound is replaced: each "turn" only counts, and on turn winOn the player wins, as an election would
    const realRound=window.playRound;
    const run=async(turns,{winOn=0,sim=true}={})=>{let played=0,overs=0;
      window.playRound=async()=>{played++;if(played===winOn){G.players[0].vp=7;G.over=true;G.winner=0;campaignFinish()}else if(played>=30){G.over=true;G.winner=null}};
      window.loop=realLoop;
      const res=await new Promise(res=>{let done=false;const end=x=>{if(done)return;done=true;res(x)};
        const cfg=JSON.parse(JSON.stringify(base));if(turns!==undefined)cfg.turns=turns;
        newGame(['Me','President'],false,{ai:[makeAI('easy'),makeAI('easy')],vp:7,campaign:cfg,sim,onEnd:end,onOver:b=>{if(b&&b.idx===1)overs++}});setTimeout(()=>end(null),1500)});
      const out={played,won:res&&res.won,timeUp:res&&res.timeUp,winner:G.winner,over:G.over,overs};await sleep(30);return out};
    const lost=await run(3);
    T('turn limit: lost at the end of turn N, not before',lost.played===3&&lost.won===false&&lost.timeUp===true&&lost.winner===1&&lost.overs===1,lost);
    const just=await run(3,{winOn:3});
    T('turn limit: winning on turn N is a win',just.played===3&&just.won===true&&just.timeUp===false&&just.winner===0,just);
    const none=await run(0,{winOn:12});
    T('turn limit: 0 means none',none.played===12&&none.won===true,none);
    const free=await run(undefined,{winOn:9});
    T('turn limit: a game given no turns has none',free.played===9&&free.won===true,free);
    window.playRound=realRound;window.loop=async()=>{};
    const r={id:'t',features:{},deck:[],shop:[],policies:[null,null,null],vp:5},st={deck:[],money:0};
    const of=x=>campaignConfig({...r,...x},st).turns;
    T('turn limit: older data gets max(8, VP + 3); a number is kept',of({})===8&&of({vp:3})===8&&of({vp:9})===12&&of({turns:0})===0&&of({turns:4})===4,[of({}),of({vp:9}),of({turns:0})]);
  }

  // ---- random slots ----
  {const rnd2=campaignPool({cost:1,faction:'Fascist'});
    T('random: filters by cost and faction',rnd2.length&&rnd2.every(k=>CARDS[k].cost===1&&CARDS[k].factions.includes('Fascist')&&CARDS[k].status==='auto'),rnd2);
    T('random: no shop-touching cards for the president',!campaignPool({},{opponent:true}).some(k=>CAMPAIGN_SHOP_TOUCH.includes(k))&&campaignPool({}).includes('intern')===false&&campaignPool({}).includes('bull'));
    const w=[];const r=campaignRollRound({id:'r',features:{},deck:['voter',{random:{cost:99}},{random:{faction:'Fascist'}}],policies:[{random:{faction:'Fascist'}},6,{random:{faction:'Fascist'}}],
      pick:[{random:{cost:2}}],shop:[{card:{random:{cost:1}}},{card:'hawk'},{card:'militia'},{card:'intern',price:4},...Array.from({length:6},()=>({card:{random:{cost:1}}}))]},{warnings:w});
    const sh=r.shop.map(s=>s.id);
    T('random: resolved, no match skipped with a warning',r.deck.length===2&&w.length===2&&r.pick.length===1&&CARDS[r.pick[0]].cost===2,[r.deck,w]);
    T('random: a shop never gets the same random card twice',new Set(sh).size===sh.length&&sh.length===10,sh);
    T('prices: printed cost, 2 for starter cards, or as given',r.shop[1].price===CARDS.hawk.cost&&r.shop[2].price===2&&r.shop[3].price===4,r.shop);
    T('random policies: by faction, never a shop-holding one',r.policies[1]===null&&r.policies[0]!==r.policies[2]&&[0,2].every(i=>POLICIES.find(p=>p.id===r.policies[i]).f==='Fascist'),r.policies);
  }

  // ---- the shipped rounds, played by bots ----
  if(rounds){
    window.loop=realLoop;
    const rolled=campaignRoll(rounds);
    T('rounds.json: every entry resolves',!rolled.warnings.length,rolled.warnings);
    for(const r of rolled.rounds){
      let n=0,bad=[];
      for(let k=0;k<3;k++){
        const state=campaignStartState(rolled);
        const res=await new Promise(res=>{let done=false;const end=x=>{if(done)return;done=true;res(x)};
          campaignStart(r,state,{pick:r.pick[0],ai0:makeAI(k?'hard':'medium'),sim:true,onEnd:end,onOver:b=>{if(!b)end(campaignResult(G))}});setTimeout(()=>end(null),20000)});
        const g=G;if(!res)bad.push('hung');else{n++;
          const want=state.deck.length+(r.pick.length?1:0);
          if(res.deck.length+res.purged.length<want)bad.push(['lost cards',res]);
          if(!r.features.money&&g.players.some(p=>p.money))bad.push('money');
          if(!r.features.classified&&g.players.some(p=>p.classified.length))bad.push('classified');
          if(!r.features.policies&&g.districts.some((d,i)=>d.policy.id!==(r.policies[i]||0)))bad.push('policy changed');
          if(!r.features.shop&&g.campaign.slots.length)bad.push('shop');
        }
        g.over=true;await sleep(60);
      }
      T(`round ${r.id}: plays to the end, flags hold`,n===3&&!bad.length,bad);
    }
  }
  return out;
}

(async()=>{
  const browser=await chromium.launch();
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,600)));
  if(process.env.TRACE){page.on('console',m=>console.log(m.text().slice(0,900)));await page.addInitScript(()=>window.TRACE=1)}
  await page.goto('file://'+path.join(tmp,'p.html'));
  const res=await page.evaluate(`(${tests})(${JSON.stringify(rounds)})`);
  await browser.close();fs.rmSync(tmp,{recursive:true,force:true});
  for(const r of res)if(!r.ok)console.log(`FAIL ${r.name} ${r.extra.slice(0,700)}`);
  for(const e of errors)console.log('FAIL page error: '+e);
  if(!rounds)console.log('(ui/tests/campaign-v1.json not found: the ten rounds were not played)');
  const bad=res.filter(r=>!r.ok).length+errors.length;
  console.log(`campaign: ${res.filter(r=>r.ok).length} pass, fail ${bad}`);
  process.exit(bad?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
