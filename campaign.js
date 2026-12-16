"use strict";
/* ============================================================
   CAMPAIGN MODE for RACE: a roguelike run of 1v1 races.
   3 acts x 5 branching steps + a boss. Deck only changes between races.
   Almost everything lives here. index.html only has a few small
   "CAMPAIGN HOOK" lines that call the window.camp* functions below.
   Save slot: localStorage key race-campaign-v1.
   ============================================================ */
(function(){
const KEY='race-campaign-v1';
// One table per opponent (key = bot level): VP target (elite/boss +2), faction theme for district policies and the enemy's extra cards.
const OPPONENTS={
  easy:{name:'BIDEN',vp:6,themes:['Progressive']},
  medium:{name:'BERNIE',vp:8,themes:['Progressive','Foreigner']},
  overthrow:{name:'DESANTIS',vp:9,themes:['Fascist']},
  hard:{name:'TRUMP',vp:10,themes:['Fascist','Corporate']},
  rl:{name:'OBAMA',vp:12,themes:['Conspiracy','Corporate']}
};
const ELITE_VP=2;                 // elites and bosses need this many extra VP
const POL_PER_RACE=3;             // distinct policies picked from the theme pool (cycled over the districts)
const nodeVp=n=>(OPPONENTS[n.lvl].vp)+(n.t==='race'?0:ELITE_VP);
// Card upgrades: ONE data table. Swap this list to change the upgrade style.
// ok(id): can this card take it. apply(c): runs on the card instance when it ENTERS PLAY (hook in onPlayed). Offered: up to 3 per upgrade.
const UPGRADES=[
  {id:'atk',name:'+1 Attack',text:'+1 Attack when played (units only).',ok:id=>CARDS[id].atk!=null,apply:c=>{c.atkMod=(c.atkMod||0)+1}},
  {id:'pop',name:'+1 popularity',text:'Gain +1 popularity when played.',ok:id=>true,apply:c=>{addPop(G.players[c.owner],1)}},
  {id:'vote',name:'Enters with 1 vote',text:'Enters play with 1 vote on it.',ok:id=>true,apply:c=>{c.votes=(c.votes||0)+1}}
];
const UP_COUNT_START=2;
const ACT_EXTRA=[2,4,6];          // extra shop cards in the enemy deck, per act (+2 elite/boss)
const WIN_BONUS={race:5,elite:8,boss:12};
const MIN_DECK=5;
const TYPE_LBL={race:'Race',elite:'Elite',boss:'Boss',shop:'Fundraiser',rally:'Rally',event:'Event'};
const TYPE_TIP={race:'1v1 race against a bot',elite:'Harder bot, bigger deck, better reward',boss:'Act boss',shop:'Spend funds on cards or remove a card',rally:'Remove a card, upgrade a card, or gain +2 starting popularity',event:'A small random event'};

const ENDORSEMENTS=[
  {id:'ground',name:'Ground Game',text:'Start each race with +2 popularity.'},
  {id:'smear',name:'Smear Folder',text:'The enemy starts each race at -2 popularity.'},
  {id:'staff',name:'Staffers',text:'Draw 1 extra card on turn 1 of each race.'},
  {id:'early',name:'Early Ballots',text:'Start each race with 1 held vote for the first election.'},
  {id:'donor',name:'Donor List',text:'Gain +$3 funds after every won race.'},
  {id:'rack',name:'Discount Rack',text:'Fundraiser cards cost 25% less.'},
  {id:'fixer',name:'Fixer',text:'Removing a card at a fundraiser is free.'},
  {id:'wide',name:'Wide Net',text:'Card rewards offer 4 cards instead of 3.'}
];
const EVENTS=[
  {t:'Leaked memo',x:'A staffer slides you a memo about the other side. Everyone wants it.',o:[
    {l:'Sell it (+$15)',f:r=>{r.funds+=15;return 'You pocket $15.'}},
    {l:'Burn it (gain a random card)',f:r=>'You gain '+giveCard(r,3)+'.'}]},
  {t:'Viral clip',x:'Your worst moment is trending. Your best moment is not.',o:[
    {l:'Lean in (+2 popularity next race)',f:r=>{r.nextPop+=2;return 'Next race you start +2 popularity.'}},
    {l:'Scrub it (+$8)',f:r=>{r.funds+=8;return 'The story dies quietly. +$8.'}}]},
  {t:'Donor dinner',x:'Rubber chicken, big checks, awkward toasts.',o:[
    {l:'Work the room (+$20, -2 popularity next race)',f:r=>{r.funds+=20;r.nextPop-=2;return '+$20, but you start the next race at -2 popularity.'}},
    {l:'Skip it (+1 popularity next race)',f:r=>{r.nextPop+=1;return 'Early night. +1 popularity next race.'}}]},
  {t:'Free AI trial',x:'A tech bro offers a bot that writes your speeches. Mostly.',o:[
    {l:'Install it (add an AI card)',f:r=>{r.deck.push('ai');return 'An AI card joins your deck.'}},
    {l:'Decline (+$6)',f:r=>{r.funds+=6;return 'You take the $6 sponsor fee anyway.'}}]},
  {t:'Town hall heckler',x:'A loud man in the third row has Opinions.',o:[
    {l:'Debate him (random card, -2 popularity next race)',f:r=>{r.nextPop-=2;return 'It went badly, but you gain '+giveCard(r,3)+'. -2 popularity next race.'}},
    {l:'Ignore him (+$5)',f:r=>{r.funds+=5;return 'The crowd donates $5 out of pity.'}}]},
  {t:'Mystery briefcase',x:'Left on your bus. It ticks. Probably a watch.',o:[
    {l:'Open it (coin flip: +$30 or -$10)',f:r=>{if(Math.random()<.5){r.funds+=30;return 'Cash! +$30.'}const l=Math.min(10,r.funds);r.funds-=l;return l?'Glitter bomb. You pay $'+l+' for cleaning.':'Glitter bomb. You are broke, so it costs nothing.'}},
    {l:'Hand it in (+1 popularity next race)',f:r=>{r.nextPop+=1;return 'Good citizen. +1 popularity next race.'}}]}
];

let run=null,view='menu',endInfo=null,msg='';
const root=()=>document.getElementById('camp');
const pickN=(a,n)=>{const b=[...a],o=[];while(o.length<n&&b.length)o.push(b.splice(Math.floor(Math.random()*b.length),1)[0]);return o};
const rnd1=a=>a[Math.floor(Math.random()*a.length)];
const poolIds=()=>SHOP_POOL.filter(k=>CARDS[k].status==='auto'&&!CARDS[k].token);
const hasPerk=id=>!!(run&&run.perks.includes(id));
const cname=id=>CARDS[id]?CARDS[id].name:id;

const E=x=>typeof x==='string'?{id:x,up:[]}:{id:x.id,up:[...(x.up||[])]};   // deck entries are {id,up:[boost ids]}; old saves held plain ids
const mkE=(id,up)=>({id,up:up?[...up]:[]});
const upName=u=>(UPGRADES.find(x=>x.id===u)||{name:u}).name;
const upTxt=e=>(e.up||[]).map(upName).join(', ');
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
// Policies for a race: from the opponent's faction pool, seeded by the node (stable). Shop-slot policies are skipped (no shop in campaign).
function themePols(lvl,seed){
  const th=OPPONENTS[lvl].themes;
  const a=POLICY_DATA.filter(p=>th.includes(p.f)&&!p.abilities.some(x=>x.mod==='shopSlots')).map(p=>p.id);
  const r=rng(seed);for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a.slice(0,POL_PER_RACE);
}
const nodePols=n=>{if(!n.seed){n.seed=(Math.random()*2147483647)|0;save()}return themePols(n.lvl,n.seed)};
function save(){try{localStorage.setItem(KEY,JSON.stringify(run))}catch(e){}}
function load(){try{const r=JSON.parse(localStorage.getItem(KEY)||'null');if(!r||r.v!==1)return null;migrate(r);return r}catch(e){return null}}
function migrate(r){ // old saves: plain-id decks, act-based VP targets
  r.deck=r.deck.map(E);
  if(r.reward&&r.reward.cards)r.reward.cards=r.reward.cards.map(E);
  (r.map||[]).forEach(a=>a.forEach(st=>st.forEach(n=>{if(n.lvl&&OPPONENTS[n.lvl])n.vp=nodeVp(n)})));
}
function wipe(){try{localStorage.removeItem(KEY)}catch(e){}}

/* ---------- run generation ---------- */
function pickExtras(lvl,n,maxCost){
  const th=(OPPONENTS[lvl]||{}).themes||[];
  const all=poolIds().filter(k=>CARDS[k].cost<=maxCost);
  const on=all.filter(k=>CARDS[k].factions.some(f=>th.includes(f)));
  const out=pickN(on,n);
  if(out.length<n)out.push(...pickN(all.filter(k=>!out.includes(k)),n-out.length));
  return out;
}
function mkRace(act,type){
  let lvl;
  if(type==='boss')lvl=['medium','hard','rl'][act];
  else if(type==='elite')lvl=['overthrow','hard','overthrow'][act];
  else lvl=act===0?'easy':act===1?rnd1(['medium','overthrow']):'hard';
  const n=ACT_EXTRA[act]+(type==='race'?0:2);
  return {t:type,lvl,seed:(Math.random()*2147483647)|0,vp:OPPONENTS[lvl].vp+(type==='race'?0:ELITE_VP),extras:pickExtras(lvl,n,[2,3,4][act]+(type==='race'?0:1)),bonus:WIN_BONUS[type]};
}
function mkNode(act,type){
  if(type==='race'||type==='elite'||type==='boss')return mkRace(act,type);
  return {t:type};
}
function genAct(act){
  const col=[];
  const pk=(a,n)=>pickN(a,n);
  col.push(['race',...pk(['race','event','shop'],rnd1([1,2]))]);
  col.push(['race',...pk(['elite','event','shop','rally'],rnd1([1,2]))]);
  col.push([rnd1(['race','elite']),...pk(['shop','event','rally','race'],rnd1([1,2]))]);
  col.push([rnd1(['race','elite']),...pk(['shop','rally','event'],rnd1([1,2]))]);
  col.push(['rally','shop',rnd1(['race','event'])]);
  const steps=col.map(c=>pickN(c,c.length).map(t=>mkNode(act,t)));
  steps.push([mkNode(act,'boss')]);
  return steps;
}
function newRun(){
  run={v:1,act:0,step:0,phase:'relic',upLeft:UP_COUNT_START,funds:0,deck:STARTER.map(id=>mkE(id)),perks:[],nextPop:0,won:0,cleared:0,removed:0,
    map:[0,1,2].map(genAct),picks:[[],[],[]],cur:null,reward:null,endo:null,node:null,at:Date.now()};
  run.endo=pickN(ENDORSEMENTS.map(e=>e.id),3);
  save();
}
const curNode=()=>run.map[run.act][run.step][run.cur];

/* ---------- shared helpers ---------- */
function giveCard(r,maxCost){const id=rnd1(poolIds().filter(k=>CARDS[k].cost<=maxCost));r.deck.push(mkE(id));return cname(id)}
function cardImg(x,extra){const e=E(x),id=e.id,up=e.up.length;return `<div class="card h ${extra||''}" data-img="${CARDS[id].img}" style="background-image:url('${CARDS[id].img}')" title="${esc(CARDS[id].name+(up?' + '+upTxt(e):''))}">${up?`<span class="cup" title="${esc(upTxt(e))}">+</span>`:''}</div>`}
const capt=x=>{const e=E(x);return `<div>${esc(cname(e.id))}${e.up.length?`<div class="cupt">+ ${esc(upTxt(e))}</div>`:''}</div>`};
function deckSorted(){return run.deck.map((e,i)=>({e,id:e.id,i})).sort((a,b)=>cname(a.id).localeCompare(cname(b.id)))}
function perkChips(){return run.perks.map(id=>{const e=ENDORSEMENTS.find(x=>x.id===id);return `<span class="cchip" title="${esc(e.text)}">${esc(e.name)}</span>`}).join('')||'<span class="muted">No relics yet</span>'}
function head(){
  return `<div class="chead"><div><b>Act ${run.act+1} of 3</b> <span class="muted">· each opponent has its own VP target</span></div>
  <div class="cstat">${ic('money')} <b>$${run.funds}</b> funds</div><div class="cstat">Deck <b>${run.deck.length}</b></div>
  <div class="cchips">${perkChips()}</div><span style="flex:1"></span>
  <button onclick="campUI('deck')">View deck</button><button onclick="campUI('exit')">Save and exit</button></div>`;
}
function popTxt(){const v=run.nextPop+(hasPerk('ground')?2:0);return v?` Next race start popularity: ${v>0?'+':''}${v}.`:''}

/* ---------- screens ---------- */
function paint(){
  const el=root();if(!el)return;
  let h='';
  if(view==='menu')h=menuHTML();
  else if(view==='end')h=endHTML();
  else if(run){
    h=head()+`<div class="cbody">`+(msg?`<div class="cmsg">${msg}</div>`:'')+({map:mapHTML,node:nodeHTML,reward:rewardHTML,startcard:startcardHTML,endorse:endorseHTML,relic:endorseHTML,upgrade:upgradeHTML,victory:victoryHTML}[run.phase]||mapHTML)()+`</div>`;
  }
  el.innerHTML=`<div class="cwrap">${h}</div>`;
}
function menuHTML(){
  const r=load();
  return `<div class="cbody cmenu"><h1 style="margin-top:0">RACE <span class="muted" style="font-size:14px">Campaign</span></h1>
  <p class="muted">A run of 1v1 races against the bots. 3 acts, each ending in a boss. Your deck only changes between races. Lose one race and the run is over.</p>
  <div class="crow">${r?`<button class="primary" onclick="campUI('continue')">Continue run</button><span class="muted">Act ${r.act+1}, step ${Math.min(r.step+1,6)} · ${r.won} race${r.won===1?'':'s'} won · $${r.funds} · deck ${r.deck.length}</span>`:''}</div>
  <div class="crow"><button ${r?'':'class="primary"'} onclick="campUI('new')">New run</button><button onclick="campUI('close')">Back</button></div></div>`;
}
function nodeBtn(n,clickable,i,state){
  const bot=n.lvl?`<img class="cav" src="${BOT_AVATARS[n.lvl]}" alt="">`:'';
  const sub=n.lvl?`${BOT_NAMES[n.lvl]} · ${n.vp} VP${n.t==='race'?'':' · +'+(n.extras.length)+' cards'}`:TYPE_TIP[n.t];
  return `<button class="cnode t-${n.t} ${state||''}" ${clickable?`onclick="campUI('pick',${i})"`:'disabled'} title="${esc(TYPE_TIP[n.t])}">${bot}<span><span class="ctype">${TYPE_LBL[n.t]}</span><br><span class="csub">${esc(sub)}</span></span></button>`;
}
function mapHTML(){
  const a=run.act,steps=run.map[a];
  const cols=steps.map((nodes,s)=>{
    const cur=s===run.step,past=s<run.step;
    return `<div class="ccol ${cur?'cur':''} ${past?'past':''}"><div class="cstep">${s===5?'Boss':'Step '+(s+1)}</div>${nodes.map((n,i)=>nodeBtn(n,cur,i,past?(run.picks[a][s]===i?'picked':'skipped'):'')).join('')}</div>`}).join('');
  return `<h2>Choose your next stop</h2><div class="cmap">${cols}</div><p class="muted">Won races: ${run.won}. Acts cleared: ${run.cleared}.</p>`;
}
function themeTxt(n){return (OPPONENTS[n.lvl].themes).join(' + ')}
function nodeHTML(){
  const n=curNode();
  if(n.t==='race'||n.t==='elite'||n.t==='boss'){
    return `<div class="cpanel"><div class="crow"><img class="cav big" src="${BOT_AVATARS[n.lvl]}" alt=""><div><h2>${TYPE_LBL[n.t]}: ${BOT_NAMES[n.lvl]}</h2>
    <div class="muted">First to <b>${n.vp} VP</b> wins (if ${BOT_NAMES[n.lvl]} gets there first, your run ends) · theme ${esc(themeTxt(n))} · win bonus $${n.bonus}</div>
    <div class="muted">${n.t==='race'?'Standard enemy deck.':'Bigger enemy deck.'} The enemy plays with their hand face up. Your starting popularity: ${(run.nextPop+(hasPerk('ground')?2:0))>=0?'+':''}${run.nextPop+(hasPerk('ground')?2:0)}${hasPerk('smear')?' (enemy -2)':''}.</div></div></div>
    <h3>Policies for this race (fixed: no policies are enacted or replaced)</h3><div class="crow cpols">${nodePols(n).map((id,i)=>`<div class="cpol"><b>${esc(DISTRICT_NAMES[i])}</b>${policyHTML(POLICIES[id-1])}</div>`).join('')}</div>
    <h3>Extra cards in the enemy deck</h3><div class="cgrid">${n.extras.map(id=>cardImg(id)).join('')||'<span class="muted">None</span>'}</div>
    <div class="crow" style="margin-top:12px"><button class="primary" onclick="campUI('start')">Start race</button><button onclick="campUI('exit')">Save and exit</button></div></div>`;
  }
  if(n.t==='shop')return shopHTML(n);
  if(n.t==='rally')return rallyHTML(n);
  return eventHTML(n);
}
function shopHTML(n){
  if(!n.offers){n.offers=pickN(poolIds().filter(k=>CARDS[k].cost<=5),4).map(id=>({id,price:Math.max(3,Math.ceil(CARDS[id].cost*5*(hasPerk('rack')?.75:1))),sold:false}));save()}
  const rp=hasPerk('fixer')?0:10+5*Math.min(run.removed,3);
  return `<div class="cpanel"><h2>Fundraiser</h2><p class="muted">Spend funds on cards, or pay to remove one from your deck. You have <b>$${run.funds}</b>.</p>
  <div class="cgrid">${n.offers.map((o,i)=>`<div class="coffer">${cardImg(o.id,o.sold?'sold':'')}<div>${esc(cname(o.id))}</div><button ${o.sold||run.funds<o.price?'disabled':''} onclick="campUI('buy',${i})">${o.sold?'Sold':'Buy $'+o.price}</button></div>`).join('')}</div>
  <div class="crow" style="margin-top:12px"><button ${run.deck.length<=MIN_DECK||run.funds<rp?'disabled':''} onclick="campUI('removepick','shop')">Remove a card ${rp?'($'+rp+')':'(free)'}</button><button class="primary" onclick="campUI('leave')">Leave</button></div></div>`;
}
function rallyHTML(){
  return `<div class="cpanel"><h2>Rally</h2><p class="muted">Time to regroup. Pick one: remove a card, upgrade a card, or +2 starting popularity.${popTxt()}</p>
  <div class="crow"><button ${run.deck.length<=MIN_DECK?'disabled':''} onclick="campUI('removepick','rally')">Remove a card from your deck</button><button onclick="campUI('upgrade')">Upgrade a card</button><button onclick="campUI('rallypop')">Gain +2 starting popularity next race</button></div></div>`;
}
function eventHTML(n){
  if(n.ev==null){n.ev=Math.floor(Math.random()*EVENTS.length);save()}
  const e=EVENTS[n.ev];
  if(n.res)return `<div class="cpanel"><h2>${esc(e.t)}</h2><p>${esc(n.res)}</p><button class="primary" onclick="campUI('leave')">Continue</button></div>`;
  return `<div class="cpanel"><h2>${esc(e.t)}</h2><p>${esc(e.x)}</p><div class="crow">${e.o.map((o,i)=>`<button onclick="campUI('event',${i})">${esc(o.l)}</button>`).join('')}</div></div>`;
}
function rewardHTML(){
  const r=run.reward;
  return `<div class="cpanel"><h2>Race won</h2><p>Race money $${r.earned} + bonus $${r.bonus}${r.donor?' + Donor List $'+r.donor:''} = <b>+$${r.earned+r.bonus+r.donor}</b> funds.</p>
  <h3>Pick a card for your deck</h3><div class="cgrid">${r.cards.map((x,i)=>`<div class="coffer">${cardImg(x)}${capt(x)}<button class="primary" onclick="campUI('take',${i})">Take</button></div>`).join('')}</div>
  <div class="crow" style="margin-top:12px"><button onclick="campUI('take',-1)">Skip</button></div></div>`;
}
function startcardHTML(){
  const r=run.reward;
  return `<div class="cpanel"><h2>Pick a starting card</h2><p class="muted">Add one card to your deck, or skip.</p>
  <div class="cgrid">${r.cards.map((x,i)=>`<div class="coffer">${cardImg(x)}${capt(x)}<button class="primary" onclick="campUI('starttake',${i})">Take</button></div>`).join('')}</div>
  <div class="crow" style="margin-top:12px"><button onclick="campUI('starttake',-1)">Skip</button><button onclick="campUI('deck')">View deck</button></div></div>`;
}
function endorseHTML(){
  const st=run.phase==='relic';
  return `<div class="cpanel"><h2>${st?'Choose a starting relic':'Boss relic'}</h2><p class="muted">Pick one relic. It lasts for the whole run.</p>
  <div class="cgrid">${run.endo.map(id=>{const e=ENDORSEMENTS.find(x=>x.id===id);return `<div class="cend"><b>${esc(e.name)}</b><div>${esc(e.text)}</div><button class="primary" onclick="campUI('endo','${id}')">Take</button></div>`}).join('')}</div></div>`;
}
function upgradeHTML(){
  return `<div class="cpanel"><h2>Upgrade your starter deck</h2><p class="muted">Upgrades left: <b>${run.upLeft}</b>. Pick a card, then pick 1 of up to 3 boosts for it.</p>
  <div class="crow"><button class="primary" onclick="campUI('upstart')">Choose a card to upgrade</button><button onclick="campUI('deck')">View deck</button></div></div>`;
}
function summaryHTML(){
  const d=endInfo.deck;
  return `<p>Acts cleared: <b>${endInfo.cleared}</b> of 3 · Races won: <b>${endInfo.won}</b> · Final funds: <b>$${endInfo.funds}</b></p>
  <div class="cchips">${endInfo.perks.map(id=>{const e=ENDORSEMENTS.find(x=>x.id===id);return `<span class="cchip" title="${esc(e.text)}">${esc(e.name)}</span>`}).join('')}</div>
  <h3>Final deck (${d.length})</h3><div class="cgrid small">${d.map(E).sort((a,b)=>cname(a.id).localeCompare(cname(b.id))).map(e=>cardImg(e)).join('')}</div>`;
}
function victoryHTML(){
  endInfo={cleared:3,won:run.won,funds:run.funds,perks:run.perks,deck:run.deck,victory:true};
  return `<div class="cpanel"><h1>Run victory</h1><p>You beat the final boss and won the whole campaign.</p>${summaryHTML()}<div class="crow"><button class="primary" onclick="campUI('finish')">Back to menu</button></div></div>`;
}
function endHTML(){
  return `<div class="cbody"><div class="cpanel"><h1>Run over</h1><p>${esc(endInfo.why||'')}</p>${summaryHTML()}<div class="crow"><button class="primary" onclick="campUI('finish')">Back to menu</button></div></div></div>`;
}
function deckModal(onPick,title,label,filter){
  const m=document.createElement('div');m.className='cmodal';m.id='cdeck';
  m.innerHTML=`<div class="cbox"><div class="crow"><h3 style="flex:1">${esc(title||'Your deck')} (${run.deck.length})</h3><button id="cdclose">Close</button></div>
  <div class="cgrid">${deckSorted().map(o=>`<div class="coffer">${cardImg(o.e,onPick?'pickme':'')}${capt(o.e)}${onPick?`<button data-i="${o.i}" ${filter&&!filter(o.e)?'disabled':''}>${esc(label||'Remove')}</button>`:''}</div>`).join('')}</div></div>`;
  root().appendChild(m);
  m.querySelector('#cdclose').onclick=()=>m.remove();
  if(onPick)m.querySelectorAll('button[data-i]').forEach(b=>b.onclick=()=>{m.remove();onPick(+b.dataset.i)});
}
function boostModal(e,opts,onTake){
  const m=document.createElement('div');m.className='cmodal';m.id='cboost';
  m.innerHTML=`<div class="cbox"><div class="crow"><h3 style="flex:1">Upgrade ${esc(cname(e.id))}: pick a boost</h3><button id="cbclose">Cancel</button></div>
  <div class="crow" style="align-items:flex-start">${cardImg(e)}<div class="cgrid">${opts.map((u,k)=>`<div class="cend"><b>${esc(u.name)}</b><div>${esc(u.text)}</div><button class="primary" data-k="${k}">Take</button></div>`).join('')}</div></div></div>`;
  root().appendChild(m);
  m.querySelector('#cbclose').onclick=()=>m.remove();
  m.querySelectorAll('button[data-k]').forEach(b=>b.onclick=()=>{m.remove();onTake(opts[+b.dataset.k])});
}
// Pick a deck card, then 1 of up to 3 boosts (from UPGRADES). done() runs after the boost is stored.
function upgradePick(done){
  deckModal(i=>{
    const e=run.deck[i],opts=UPGRADES.filter(u=>u.ok(e.id)&&!e.up.includes(u.id)).slice(0,3);
    if(!opts.length)return;
    boostModal(e,opts,u=>{e.up.push(u.id);save();msg=`Upgraded ${esc(cname(e.id))}: ${esc(u.name)}.`;done()});
  },'Pick a card to upgrade','Upgrade',e=>UPGRADES.some(u=>u.ok(e.id)&&!e.up.includes(u.id)));
}

/* ---------- actions ---------- */
function advance(){
  run.step++;run.cur=null;run.reward=null;run.endo=null;run.phase='map';
  if(run.step>=6){run.cleared++;run.act++;run.step=0;if(run.act>=3){run.act=2;run.step=5;run.phase='victory'}}
  save();paint();
}
function finishNode(){advance()}
function startRace(){
  const n=curNode();
  const enemy=[...STARTER,...n.extras];
  const pols=nodePols(n);
  const hp=run.nextPop+(hasPerk('ground')?2:0);
  const camp={noShop:true,faceUp:true,intent:true,t:n.t,lvl:n.lvl,bonus:n.bonus,hp,pols,fixedPol:true,target:n.vp,
    perks:[...run.perks]};
  run.phase='racing';save();
  hideCamp();
  const names=['You',BOT_NAMES[n.lvl]];
  newGame(names,false,{ai:[null,makeAI(n.lvl)],pool:'auto',vp:n.vp,campaign:camp,decks:[run.deck.map(E),enemy],
    startPop:[hp,hasPerk('smear')?-2:0]});
}
function leaveRaceUI(){ // back from the table to the campaign screens
  try{toMain()}catch(e){}
  const s=document.getElementById('setup');if(s)s.hidden=true;
  showCamp();
}
function endRun(why){
  endInfo={cleared:run?run.cleared:0,won:run?run.won:0,funds:run?run.funds:0,perks:run?run.perks:[],deck:run?run.deck:[],why};
  wipe();run=null;view='end';paint();
}
async function raceOver(best){
  const g=G,c=g.campaign;if(!c||c.done)return;c.done=true;
  const me=g.players[0],won=best.idx===0;
  const earned=Math.max(0,me.money||0);
  const wasOver=g.overthrew&&g.overthrew.p===best.idx&&g.overthrew.round===g.round;
  const why=wasOver&&!won?`Overthrown: ${best.name} controlled the Districts and overthrew you. You were on ${me.vp} VP.`:`${best.name} won the race with ${best.vp} VP${wasOver?' (by overthrow)':''}. You finished on ${me.vp} VP.`;
  leaveRaceUI();
  if(!won){endRun(why);return}
  run.won++;
  const donor=hasPerk('donor')?3:0;
  run.funds+=earned+c.bonus+donor;
  const n=curNode(),ac=run.act;
  const maxC=[3,4,6][ac],minC=n.t==='race'?1:2;
  const cand=poolIds().filter(k=>CARDS[k].cost<=maxC&&CARDS[k].cost>=minC);
  const rw=id=>mkE(id,Math.random()<.15?pickN(UPGRADES.filter(u=>u.ok(id)),1).map(u=>u.id):[]); // now and then an already-upgraded card
  run.reward={earned,bonus:c.bonus,donor,cards:pickN(cand,hasPerk('wide')?4:3).map(rw)};
  run.phase='reward';run.picks[ac][run.step]=run.cur;
  save();view='run';msg='';paint();
}

window.campUI=function(a,x){
  msg='';
  if(a==='new'){newRun();view='run';paint();return}
  if(a==='continue'){
    run=load();if(!run){paint();return}
    if(run.phase==='racing'){endRun('You left a race in progress, which counts as a loss.');return}
    view='run';paint();return}
  if(a==='close'){hideCamp();const s=document.getElementById('setup');if(s)s.hidden=false;return}
  if(a==='finish'){view='menu';endInfo=null;run=null;paint();return}
  if(a==='exit'){save();run=null;view='menu';paint();return}
  if(a==='deck'){deckModal(null);return}
  if(!run)return;
  const ac=run.act;
  if(a==='pick'){run.cur=x;run.picks[ac][run.step]=x;run.phase='node';save();paint();return}
  if(a==='start'){startRace();return}
  if(a==='leave'){finishNode();return}
  if(a==='buy'){const n=curNode(),o=n.offers[x];if(!o||o.sold||run.funds<o.price)return;run.funds-=o.price;o.sold=true;run.deck.push(mkE(o.id));save();paint();return}
  if(a==='removepick'){
    const where=x;
    deckModal(i=>{
      const id=run.deck[i].id;
      if(where==='shop'){const rp=hasPerk('fixer')?0:10+5*Math.min(run.removed,3);if(run.funds<rp||run.deck.length<=MIN_DECK)return;run.funds-=rp;run.removed++;run.deck.splice(i,1);save();msg=`Removed ${esc(cname(id))}.`;paint()}
      else{if(run.deck.length<=MIN_DECK)return;run.deck.splice(i,1);run.removed++;save();msg=`Removed ${esc(cname(id))}.`;finishNode()}
    },'Pick a card to remove');return}
  if(a==='upstart'){upgradePick(()=>{run.upLeft--;if(run.upLeft<=0)run.phase='map';save();paint()});return}
  if(a==='upgrade'){upgradePick(()=>finishNode());return}
  if(a==='rallypop'){run.nextPop+=2;save();finishNode();return}
  if(a==='event'){const n=curNode(),e=EVENTS[n.ev];n.res=e.o[x].f(run);save();paint();return}
  if(a==='starttake'){if(x>=0&&run.reward&&run.reward.cards[x])run.deck.push(E(run.reward.cards[x]));run.reward=null;run.phase='upgrade';save();paint();return}
  if(a==='take'){
    if(x>=0)run.deck.push(E(run.reward.cards[x]));
    const n=curNode();
    if(n.t==='boss'){
      if(run.act===2){run.cleared++;run.phase='victory';wipe();paint();return}
      const left=ENDORSEMENTS.filter(e=>!run.perks.includes(e.id)).map(e=>e.id);
      run.endo=pickN(left,3);run.phase='endorse';save();paint();return}
    advance();return}
  if(a==='endo'){run.perks.push(x);if(run.phase==='relic'){run.endo=null;const cand=poolIds().filter(k=>CARDS[k].cost<=3&&CARDS[k].cost>=1);run.reward={cards:pickN(cand,3).map(id=>mkE(id))};run.phase='startcard';save();paint();return}save();advance();return}
};

/* ---------- show / hide ---------- */
function ensureDom(){
  if(document.getElementById('camp'))return;
  const st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  const d=document.createElement('div');d.id='camp';d.hidden=true;document.body.appendChild(d);
}
function showCamp(){ensureDom();document.body.classList.add('camp-on');root().hidden=false;paint()}
function hideCamp(){const r=root();if(r)r.hidden=true;document.body.classList.remove('camp-on')}
window.campaignOpen=function(){
  ensureDom();const s=document.getElementById('setup');if(s)s.hidden=true;
  run=null;view='menu';showCamp();
};

/* ---------- hooks called from index.html (small CAMPAIGN HOOK lines) ---------- */
// Called by newGame after the players exist, before the first turn.
window.campaignInit=function(g,cfg){
  const c=g.campaign;
  g.players.forEach((p,i)=>{
    if(cfg.decks&&cfg.decks[i])p.deck=shuffle(cfg.decks[i].map(x=>{const e=E(x),k=mk(e.id,i);if(i===0&&e.up.length)k.up=[...e.up];return k}));
    const sp=(cfg.startPop&&cfg.startPop[i])||0;p.pop=sp;p.popStart=sp;p.upop=sp;
  });
  const me=g.players[0];
  if(c.perks.includes('early'))me.bank=(me.bank||0)+1;
  if(c.perks.includes('staff'))drawCards(me,1);
  g.vpWin=Math.max(1,cfg.vp||g.vpWin);
  if(c.pols){ // fixed, opponent-themed policies (offerPolicy is disabled by hook while c.fixedPol)
    g.districts.forEach((d,i)=>{d.policy={...POLICIES[c.pols[i%c.pols.length]-1]}});
    if(typeof fillSlots==='function')fillSlots();
  }
};
// Hook (onPlayed): a card that enters play applies its upgrades (data table UPGRADES).
window.campApplyUp=function(c){
  if(!c.up||!c.up.length)return;
  c.up.forEach(id=>{const u=UPGRADES.find(x=>x.id===id);if(u)u.apply(c)});
};
// Display only: the enemy's hand and laid cards are shown face up. Classified stays hidden. Game logic never reads this.
window.campSee=function(c){
  if(!G||!G.campaign||!G.campaign.faceUp)return false;
  const o=G.players[c.owner];return !!(o&&o.ai&&!o.classified.includes(c));
};
window.campIntent=function(p){
  if(!G||!G.campaign||!G.campaign.intent||!p.ai)return '';
  let t;
  if(p.ai.style==='over')t='Going for Overthrow';
  else if(p.strat&&p.stratR===G.round)t={rush:'Going for President',eco:'Building up',def:'Going for Overthrow'}[p.strat]||'Going for President';
  else t=p.ai.level==='easy'?'Playing it by ear':'Going for President';
  return `<div class="cintent" title="What the bot is aiming for this turn">Intent: ${t}</div>`;
};
window.campaignRaceOver=raceOver;
window.campaignMenuLeave=async function(){
  if(!G||!G.campaign||G.campaign.done)return;
  const ok=await confirmBox('Concede this race? Losing a race ends the run.');
  if(!ok||!G||G.campaign.done)return;
  G.campaign.done=true;leaveRaceUI();endRun('You conceded the race.');
};

/* ---------- menu button ---------- */
function addButton(){
  const st=document.getElementById('start');if(!st||document.getElementById('campBtn'))return;
  const b=document.createElement('button');b.id='campBtn';b.textContent='Campaign';b.onclick=window.campaignOpen;
  st.parentNode.insertBefore(b,st.nextSibling);
}
const CSS=`
body.camp-on{overflow:auto}
#camp{position:fixed;inset:0;z-index:35;background:var(--bg);overflow:auto}
#camp[hidden]{display:none}
#camp .cwrap{max-width:1180px;margin:0 auto;padding:10px 14px 40px}
#camp .chead{display:flex;gap:14px;align-items:center;flex-wrap:wrap;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:8px 12px}
#camp .cstat{display:flex;gap:4px;align-items:center}
#camp .cchips{display:flex;gap:6px;flex-wrap:wrap}
#camp .cchip{background:#2b2335;border:1px solid var(--gold);color:var(--gold);border-radius:12px;padding:1px 8px;font-size:12px}
#camp .cbody{padding:12px 2px}
#camp .cmenu{max-width:560px;margin:50px auto;background:var(--panel);padding:24px;border-radius:14px;border:1px solid var(--line)}
#camp .crow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0}
#camp .cmsg{background:#0f2a2a;border:1px solid #3fe6d8;border-radius:8px;padding:6px 10px;margin-bottom:8px}
#camp .cmap{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:start}
#camp .ccol{background:#1a1520;border:1px solid var(--line);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:8px;min-height:120px}
#camp .ccol.cur{border-color:var(--gold);box-shadow:0 0 0 2px #e0b83a55}
#camp .ccol.past{opacity:.6}
#camp .cstep{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
#camp .cnode{display:flex;gap:8px;align-items:center;text-align:left;padding:8px;border-left:5px solid #574e66;min-height:54px}
#camp .cnode:disabled{opacity:1;cursor:default}
#camp .ccol:not(.cur) .cnode{opacity:.75}
#camp .cnode.skipped{opacity:.35!important}
#camp .cnode.picked{box-shadow:0 0 0 2px var(--gold)}
#camp .t-race{border-left-color:#d03a3a}#camp .t-elite{border-left-color:#c05bd8}#camp .t-boss{border-left-color:#ffb020;background:#3b2f1a}
#camp .t-shop{border-left-color:#3fc46c}#camp .t-rally{border-left-color:#3d8fe5}#camp .t-event{border-left-color:#3fe6d8}
#camp .ctype{font-weight:700}#camp .csub{font-size:12px;color:var(--muted)}
#camp .cav{width:34px;height:34px;border-radius:50%;object-fit:cover;border:2px solid var(--gold);background:#7fb3e6;flex:none}
#camp .cav.big{width:72px;height:72px}
#camp .cpanel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px;max-width:980px;margin:0 auto}
#camp .cgrid{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
#camp .cgrid.small .card.h{width:68px;height:95px}
#camp .coffer{display:flex;flex-direction:column;gap:4px;align-items:center;width:112px;text-align:center;font-size:12px}
#camp .coffer button{font-size:12px;padding:4px 6px}
#camp .coffer>div:nth-child(2){min-height:2.7em}
#camp .card.sold{opacity:.3}
#camp .card.pickme{cursor:pointer}
#camp .cend{background:#1a1520;border:1px solid var(--gold);border-radius:10px;padding:10px;width:220px;display:flex;flex-direction:column;gap:6px}
#camp .card{position:relative}
.cup{position:absolute;top:2px;right:2px;min-width:18px;height:18px;border-radius:9px;background:var(--gold,#e0b83a);color:#1a1520;font-weight:800;font-size:14px;line-height:18px;text-align:center;z-index:3;pointer-events:auto}
#camp .cupt{font-size:11px;color:var(--gold)}
#camp .cpols{align-items:flex-start;gap:12px}#camp .cpol{width:250px;font-size:12px}
#campPill{position:fixed;left:8px;top:40px;z-index:30;background:#1a1520e8;border:1px solid var(--gold,#e0b83a);border-radius:10px;padding:4px 10px;font-size:13px;max-width:360px}
#campPill[hidden]{display:none}
#camp .cmodal{position:fixed;inset:0;z-index:36;background:rgba(0,0,0,.8);display:grid;place-items:center}
#camp .cbox{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;max-width:min(1100px,96vw);max-height:90vh;overflow:auto}
#opps .seat .cintent{grid-column:1/3;font-size:12px;color:var(--gold);justify-self:start}
body.camp-race #opps .seat .fan{height:64px}
body.camp-race #opps .seat .fan .cb{width:46px;height:64px;margin-left:-26px}
body.camp-race #opps .seat .fan .cb:first-child{margin-left:0}
@media (max-width:900px){#camp .cmap{grid-template-columns:1fr}}
`;
document.addEventListener('DOMContentLoaded',()=>{addButton()});
if(document.readyState!=='loading')addButton();
// mark race screens so the enemy fan can be drawn larger
setInterval(()=>{
  const inRace=!!(typeof G!=='undefined'&&G&&G.campaign&&!G.campaign.done);
  document.body.classList.toggle('camp-race',!!(typeof G!=='undefined'&&G&&G.campaign));
  let pl=document.getElementById('campPill');
  if(inRace&&!pl){pl=document.createElement('div');pl.id='campPill';document.body.appendChild(pl)}
  if(pl){pl.hidden=!inRace;if(inRace){const c=G.campaign,o=OPPONENTS[c.lvl];pl.innerHTML=`<b>${esc(o.name)}</b>: first to <b>${G.vpWin} VP</b> wins · policies fixed (${esc(o.themes.join(' + '))})`}}
},400);
// "+" badge on upgraded cards in the race (hand and table), added right after each render
new MutationObserver(()=>{
  if(typeof G==='undefined'||!G||!G.campaign)return;
  document.querySelectorAll('#game .card[data-uid]:not([data-upd])').forEach(el=>{
    el.dataset.upd='1';const c=findCard(+el.dataset.uid);
    if(c&&c.up&&c.up.length){const b=document.createElement('span');b.className='cup';b.title=c.up.map(upName).join(', ');b.textContent='+';el.appendChild(b)}
  });
}).observe(document.documentElement,{childList:true,subtree:true});
window.__campaign={get run(){return run},ENDORSEMENTS,EVENTS,load};
})();
