// Campaign ("Presidents"): a ladder of 1v1 elections. Seat 0 is the player, seat 1 the president.
// Rules side only; everything is gated on G.campaign, so other games behave exactly as before. The UI owns the screens and the save.
// newGame(names, false, {ai:[null,bot], avatars, vp, campaign:cfg, onEnd, onOver}) where cfg is already resolved (no random entries):
//   {round, turns:N (win by the end of turn N or lose; 0 or missing = no limit), features:{popularity,money,shop,classified,policies,overthrow}, playerDeck:[{id,tag}], purged:[{id,tag}], money,
//    oppDeck:[id], policies:[id|null ×3], shop:[{id,price}], first:0|1|null}
// G.campaign = {round, turns, timeUp, features, moneyIn, slots:[{id,price,sold}], cards:[{id,tag}], nextTag, done, result}. G.shop = ids of the unsold slots, in slot order.

const CAMPAIGN_BANNED_POLICIES=[5,6]; // "Holds shop cards": the campaign shop is fixed, so these are never in play
const CAMPAIGN_SHOP_TOUCH=['intern','foreign-aid','hyperstition','trading-card-scalper','bull','houthi-pirates','victim']; // never rolled into an opponent's deck
const CAMPAIGN_FEATURES={popularity:true,money:true,shop:true,classified:true,policies:true,overthrow:true};

// A round's turn limit. Data from before there was one (no "turns") gets max(8, VP to win + 3); 0 = no limit.
const campaignTurns=r=>Number.isFinite(r.turns)?Math.max(0,Math.floor(r.turns)):Math.max(8,(+r.vp||0)+3);

/* ---------- rolling random slots and building a game (used by the UI, the editor and tools/campaign-sim.cjs) ---------- */
// The cards a random slot can become: normal shop cards that the game runs by itself.
function campaignPool(filter={},{opponent=false,exclude=[]}={}){
  return SHOP_POOL.filter(k=>{const d=CARDS[k];return k!=='card-back'&&d.status==='auto'&&!d.campaign
    &&(filter.cost==null||filter.cost===''||d.cost===+filter.cost)&&(!filter.faction||d.factions.includes(filter.faction))
    &&!(opponent&&CAMPAIGN_SHOP_TOUCH.includes(k))&&!exclude.includes(k)});
}
// Entry = 'card-id' | {random:{cost?,faction?}} -> card id, or null (unknown card, or nothing matches)
function campaignResolve(entry,opts={}){
  if(typeof entry==='string')return CARDS[entry]?entry:null;
  if(!entry||!entry.random)return null;
  const pool=campaignPool(entry.random,opts);const r=opts.rand||Math.random;
  return pool.length?pool[Math.floor(r()*pool.length)]:null;
}
// Printed cost; a starter card (printed cost 0) sells for 2.
function campaignDefaultPrice(id){const d=CARDS[id];return !d.cost&&(d.starter||d.campaign)?2:(d.cost||0)}
// One round of rounds.json with every random slot rolled. Skipped entries are reported in warnings.
function campaignRollRound(round,{rand=Math.random,warnings=[]}={}){
  const where=round.id||round.president||'?';
  const list=(entries,what,opts)=>(entries||[]).map(e=>{const id=campaignResolve(e,{rand,...opts});if(!id)warnings.push(`${where}: no card for ${what} entry ${JSON.stringify(e)}`);return id}).filter(Boolean);
  // shop: the fixed cards first, so a random slot never repeats one of them; the order of the slots is kept
  const slots=(round.shop||[]).map(s=>({entry:s.card,price:s.price,id:typeof s.card==='string'?campaignResolve(s.card):null}));
  for(const s of slots){if(typeof s.entry==='string')continue;s.id=campaignResolve(s.entry,{rand,exclude:slots.map(o=>o.id).filter(Boolean)})}
  slots.filter(s=>!s.id).forEach(s=>warnings.push(`${where}: no card for shop entry ${JSON.stringify(s.entry)}`));
  const used=(round.policies||[]).filter(p=>typeof p==='number');
  const policies=[0,1,2].map(i=>{const e=(round.policies||[])[i];if(e==null)return null;
    if(typeof e==='number'){const ok=POLICIES.some(p=>p.id===e)&&!CAMPAIGN_BANNED_POLICIES.includes(e);if(!ok)warnings.push(`${where}: policy ${e} can't be used`);return ok?e:null}
    const f=e.random&&e.random.faction;const pool=POLICIES.filter(p=>(!f||p.f===f)&&!CAMPAIGN_BANNED_POLICIES.includes(p.id)&&!used.includes(p.id));
    if(!pool.length){warnings.push(`${where}: no policy for ${JSON.stringify(e)}`);return null}
    const id=pool[Math.floor(rand()*pool.length)].id;used.push(id);return id});
  return {...round,features:{...CAMPAIGN_FEATURES,...round.features},deck:list(round.deck,'opponent deck',{opponent:true}),pick:list(round.pick,'card pick'),
    shop:slots.filter(s=>s.id).map(s=>({id:s.id,price:s.price!=null?+s.price:campaignDefaultPrice(s.id)})),policies};
}
// The whole campaign rolled once: {v, start:{deck:[id],money}, rounds:[rolled round], warnings}. Store this in the save.
function campaignRoll(data,{rand=Math.random}={}){
  const warnings=[];const start=data.start||{};
  return {v:data.v||1,
    start:{deck:(start.deck||[]).map(e=>{const id=campaignResolve(e,{rand});if(!id)warnings.push(`start: no card for ${JSON.stringify(e)}`);return id}).filter(Boolean),money:+start.money||0},
    rounds:(data.rounds||[]).map((r,i)=>{const o=campaignRollRound(r,{rand,warnings});if(o.first===undefined)o.first=i===0?0:null;return o}),
    warnings};
}
const campaignNextTag=cards=>cards.reduce((m,c)=>Math.max(m,(+c.tag||0)+1),1);
// The player's state before round 1: {deck:[{id,tag}], purged:[{id,tag}], money}
function campaignStartState(rolled){return {deck:rolled.start.deck.map((id,i)=>({id,tag:i+1})),purged:[],money:rolled.start.money||0}}
// Resolved cfg for newGame. pick = the card id chosen before the round (added to the deck for good: the result carries it).
function campaignConfig(round,state,{pick=null,first}={}){
  const deck=state.deck.map(e=>({...e})),purged=(state.purged||[]).map(e=>({...e}));
  if(pick)deck.push({id:pick,tag:campaignNextTag([...deck,...purged])});
  return {round:round.id,turns:campaignTurns(round),features:{...CAMPAIGN_FEATURES,...round.features},playerDeck:deck,purged,money:state.money||0,
    oppDeck:[...round.deck],policies:[...(round.policies||[null,null,null])],shop:round.shop.map(s=>({...s})),
    first:first!==undefined?first:(round.first??null)};
}
// Starts the election for a rolled round. ai0 (a bot for the player's seat) is for headless runs.
function campaignStart(round,state,{pick=null,first,onEnd,onOver,names,avatars,ai0=null,bot,sim=false,handoff=false}={}){
  const campaign=campaignConfig(round,state,{pick,first});
  newGame(names||['You',round.president||'President'],handoff,{ai:[ai0,bot||makeAI(round.brain||'medium')],avatars,vp:round.vp,campaign,onEnd,onOver,sim,pool:'auto'});
  return campaign;
}

/* ---------- inside a game ---------- */
// Called by newGame once the normal setup is done and before the first turn.
function campaignInit(G,cfg){
  const c=cfg.campaign;const features={...CAMPAIGN_FEATURES,...c.features};
  const all=[...(c.playerDeck||[]),...(c.purged||[])];
  const state=G.campaign={round:c.round,turns:c.turns>0?Math.floor(c.turns):0,timeUp:false,features,moneyIn:+c.money||0,slots:[],cards:[],nextTag:campaignNextTag(all),done:false,result:null};
  Object.defineProperty(G,'campaignOnEnd',{value:cfg.onEnd||c.onEnd||null,writable:true,configurable:true,enumerable:false}); // not copied by clones, snapshots or the bot worker
  const [me,opp]=G.players;
  for(const p of G.players){p.deck=[];p.hand=[];p.discard=[];p.classified=[];p.purged=[];p.money=0}
  const own=e=>{const k=mk(e.id,0);k.camp=e.tag;state.cards.push({id:e.id,tag:e.tag});return k};
  me.deck=shuffle((c.playerDeck||[]).filter(e=>CARDS[e.id]).map(own));
  me.purged=(c.purged||[]).filter(e=>CARDS[e.id]).map(own);
  opp.deck=shuffle((c.oppDeck||[]).filter(id=>CARDS[id]).map(id=>mk(id,1)));
  if(features.money)me.money=state.moneyIn;else for(const p of G.players)campaignNoMoney(p);
  const preset=[0,1,2].map(i=>{const id=(c.policies||[])[i];return CAMPAIGN_BANNED_POLICIES.includes(id)?null:POLICIES.find(p=>p.id===id)||null});
  G.districts.forEach((d,i)=>{d.policy=preset[i]?{...preset[i]}:{...NO_POLICY};d.slot=[]});
  G.policyDeck=shuffle(POLICIES.filter(p=>!CAMPAIGN_BANNED_POLICIES.includes(p.id)&&!preset.includes(p)).map(p=>({...p})));G.policyDiscard=[];
  state.slots=features.shop?(c.shop||[]).filter(s=>CARDS[s.id]).map(s=>({id:s.id,price:s.price!=null?+s.price:campaignDefaultPrice(s.id),sold:false})):[];
  G.shopDeck=[];G.shopDiscard=[];G.shop=[];campaignSyncShop(G);
  G.president=c.first===0||c.first===1?c.first:rnd(2);G.seat=0;
  // the search's public record of who owns what starts from these decks, not the normal starting deck
  G.__pubLedger={};for(const p of G.players){const m=G.__pubLedger[p.idx]={};for(const k of [...p.deck,...p.purged])m[k.id]=(m[k.id]||0)+1}
}
// money off: nobody has or gains any, whatever the effect
function campaignNoMoney(p){Object.defineProperty(p,'money',{get:()=>0,set(){},enumerable:true,configurable:true})}

/* ---------- the fixed shop ---------- */
function campaignSyncShop(g=G){g.shop.length=0;for(const s of g.campaign.slots)if(!s.sold)g.shop.push(s.id)}
// price of G.shop[i] (id); without an index, the cheapest unsold copy of that card
function campaignPrice(id,i){
  const left=G.campaign.slots.filter(s=>!s.sold);
  if(i!=null&&left[i]&&left[i].id===id)return left[i].price;
  const p=left.filter(s=>s.id===id).map(s=>s.price);return p.length?Math.min(...p):C(id).cost;
}
// G.shop[i] leaves the shop (bought or taken by an effect): its slot shows Sold. Returns the card id.
function campaignTake(i){const s=G.campaign.slots.filter(s=>!s.sold)[i];if(!s)return null;s.sold=true;campaignSyncShop();return s.id}
// an effect took a shop card and then gave it back (card = the card object it had become, if any)
function campaignShopBack(id,card){
  const s=G.campaign.slots.find(s=>s.sold&&s.id===id);if(s){s.sold=false;campaignSyncShop()}
  if(card&&card.camp!=null){G.campaign.cards=G.campaign.cards.filter(e=>e.tag!==card.camp);delete card.camp}
}
const campaignCanBuy=p=>p.idx===0&&G.campaign.features.shop;
// a card the player got from the shop: it is theirs for the rest of the campaign
function campaignTag(c,p){if(p.idx!==0||c.camp!=null)return;c.camp=G.campaign.nextTag++;G.campaign.cards.push({id:c.id,tag:c.camp})}

// "Choose one" options that can do something here: no Refresh, no Buy without something affordable, no $ with money off.
function campaignOptions(p,options){
  const dead=s=>{const rs=resolveStep(s);return rs.length>0&&rs.every(r=>r.a==='refresh'
    ||(r.a==='buy'&&!(campaignCanBuy(p)&&G.shop.some((id,i)=>campaignPrice(id,i)<=p.money)))
    ||(!G.campaign.features.money&&r.a==='gain'&&r.res==='money'))};
  return options.map((o,i)=>i).filter(i=>!((options[i].do||[]).length&&options[i].do.every(dead)));
}

/* ---------- the end of the election ---------- */
// {won, money, deck:[{id,tag}], purged:[{id,tag}]}: every card the player brought or bought, wherever it is now.
function campaignResult(g=G){
  const where=new Map();
  const see=(c,purged)=>{if(c&&c.camp!=null&&(purged||!where.has(c.camp)))where.set(c.camp,{id:c.id,purged})};
  for(const p of g.players){p.purged.forEach(c=>see(c,true));for(const z of ['hand','deck','discard','classified'])p[z].forEach(c=>see(c,false))}
  g.districts.forEach(d=>d.cards.forEach(c=>see(c,false)));(g.limbo||[]).forEach(c=>see(c,false));
  const deck=[],purged=[];
  for(const e of g.campaign.cards){const w=where.get(e.tag);(w&&w.purged?purged:deck).push({id:w?w.id:e.id,tag:e.tag})} // in no zone right now = still owned
  return {won:!!g.over&&g.winner===0,timeUp:!!g.campaign.timeUp,money:g.campaign.features.money?g.players[0].money:g.campaign.moneyIn,deck,purged};
}
// The election is decided (G.over and G.winner are set): hand the result to cfg.onEnd, once. Deferred a tick, so a new game started from
// onEnd does not run into the end of this one.
function campaignFinish(g=G){
  if(g.__search||g.campaign.done)return;g.campaign.done=true;
  setTimeout(()=>{const r=g.campaign.result=campaignResult(g);if(g.campaignOnEnd)g.campaignOnEnd(r)},30);
}
// The last turn of the limit is over, end-of-turn scoring included, and nobody has won: the player is out of turns and loses.
// Only the real game's turn loop asks this, so the bots know nothing of it.
function campaignTimeUp(g=G){
  if(g.over||!g.campaign.turns||g.round<g.campaign.turns)return;
  g.over=true;g.phase='Game over';g.winner=1;g.target=null;g.campaign.timeUp=true;
  log(`Out of turns: the election had to be won in ${g.campaign.turns}.`);
  if(g.onOver)g.onOver(g.players[1]);campaignFinish(g);if(!g.sim)render();
}
