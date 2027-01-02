"use strict";
/* ============================================================
   CARD DATA (transcribed from the card art)
   name|pop|atk ('' = not a unit, * = variable)|cost|factions
   ============================================================ */
const RAW=`5G Tower|2||3|Conspiracy
Adderall|2||0|Corporate Conspiracy
Adrenochrome|-3||1|Conspiracy
AI|-1|1||Foreigner Parasite|token=1
AI Creative Cosiety|1||2|Corporate Progressive Conspiracy
AI Polycule|1|1|1|Corporate Progressive
Alcohol|1||0|Fascist Conspiracy
Alien|-2|1|2|Foreigner Conspiracy
All Natural Test|-2||3|Fascist
Antifa|-2|3|1|Progressive Conspiracy
Anunnaki|-3|3|3|Conspiracy
Assassinate|-3||2|State
Assassination Attempt|3||2|Fascist
Asylum Seeker|1|2|1|Foreigner
Auto Gecko|-1|3|1|Fascist
Baby Rattler|-4|2|2|Fascist
Ban Shrooms|-3||1|Fascist Conspiracy
Bat|-3|2|2|Foreigner Conspiracy
Battle Droid|-3|3|2|Corporate Foreigner Parasite
Bear|-1|3|3|Corporate
Black Bloc|0|0|1|Progressive
Blonde|2|0|1|Fascist Conspiracy
Book Worm|1|*|3|Fascist
Russian Bot|2|1|1|Progressive Foreigner Parasite
Bull|3|3|3|Corporate
Bureaucrat|-4|1|3|Corporate
Cancel|-1||1|Progressive
Chinese Businesswoman|1|1|3|Corporate Foreigner
Clockwork Elves|-2|2|5|Conspiracy
Coyote|0|2|2|Foreigner
Crisis Actor|1|1|1|Conspiracy Citizen
Dark Money|-3||0|Corporate|starter=1,pos=2
DD|2|1|2|Corporate Fascist
Deepfake|-2||1|Child
Dove|2|1|2|Progressive
Drain the Swamp|1||3|Fascist
Education Camp|-2||1|Fascist Foreigner
Ex CEO|-3|1|3|Corporate Fascist Foreigner
Exorcist|0|3|2|Fascist
Fast Food|-1||1|Corporate|retired=1
Feminist|1|2|1|Progressive Citizen
Fentanyl|-2||0|Foreigner Conspiracy
Fish Ins|-3|2|3|Foreigner Citizen
Florida Man|2|1|1|Foreigner
Foreign AIds|-2|*|3|Foreigner
FOX|2|2|1|Fascist
Freedom Fighter|2|4|4|Citizen
Gay Frogs|1|2|1|Conspiracy
Ghostly Grifter|0|2|2|Child
Ghosts|-4|6|4|Fascist
GOD|-5|5|5|Fascist Foreigner Conspiracy
Hawk|-2|3|2|Fascist
HOA|-1|2|0|Fascist|starter=1,pos=0
Hollow Earth|-2||3|Conspiracy
Houthi Pirates|-3|3|2|Progressive Foreigner
Hyperstition|4||2|Conspiracy
ICE|-3|2|3|State Fascist
Illuminati Initiate|-1|2|2|Conspiracy
Info Radio Host|-3|2|2|Corporate Fascist
Intern|2|1|0|Foreigner|starter=1,pos=5
Internet Forum Consultant|-1|2|3|Progressive
Israel|-3||2|Foreigner Conspiracy
Lame Stream Media|-3||1|Corporate Progressive
Lizard|-2|2|4|Conspiracy
M.E.T.A|-3||3|Corporate
Macro Plastics|-4||4|Corporate Conspiracy|retired=1
Mail in Voting|-10||2|Fascist Progressive
Masons|-3|5|4|Conspiracy
Master Debater|2|2|2|Fascist
Migrant Worker|0|2|2|Foreigner Citizen
MK Ultra|-3||2|State
Molotov Cocktail|-2||1|Progressive
Moon|2||1|Conspiracy
Music Cultists|0|2|2|Progressive
Old Enough to Vote|2|1|1|Child
Operative|-2|3|2|State
Operative Paperclip|-1|3|2|Conspiracy
Panther|-4|1|4|Progressive
Patriots|0|2|1|Fascist
Phase End Police|-1|6|2|State
Plane 2-4|2|1|2|Foreigner Conspiracy
Popstar|-2|2|4|Progressive
Post Birth Abortion|-2||2|Progressive Conspiracy
Pride Boys|-1|2|1|Fascist
Proletariat|1|2|1|Progressive Citizen
Protestor|1|0|0|Citizen|starter=1,pos=4
Proxy Pylon|0|2|2|Fascist
Purity Tester|3|2|2|Child
Q|-3|1|3|Conspiracy
Rally|0|1|0|Progressive|starter=1,pos=1
Real Fake News|-2||2|Corporate Conspiracy
Macro Plastics Holding Red-40|-3||3|Corporate Conspiracy
Redact|-2||1|Corporate Conspiracy
Resentment|1||2|Cabal Parasite|retired=1
Round Earth|-3||4|Corporate Conspiracy
Russian Bot FARM|-2||2|Foreigner|retired=1
Rust Belt Worker|2|2|2|Citizen
Satan|6|6|6|Progressive Foreigner Conspiracy
Seeing Stone|1||2|Corporate Conspiracy
Self Insert|0|1|3|Child
Semi-Auto Assault Rifle|-2||1|Fascist
Shadow|2|1|0|Conspiracy|starter=1,pos=7
Silence|-1||0|Cabal|starter=1,pos=6
Space Laser|-2||2|Conspiracy
State-Assigned Body|1|1|3|Child
Student Activist|0|2|1|Progressive
Subversive Socialist|0|2|2|Progressive
Confederate Statue|-3|4|3|Fascist
Synthetic Flock|0|0|2|Corporate Fascist Progressive
T.A.R.O.T. W.I.T.C.H.|0|2|2|Progressive Conspiracy
Tech Bro|0|1|1|Corporate Citizen
Terrorist|-2|4|3|Foreigner
Think Tank|-1|1|3|Child|retired=1
To the Moon|3||1|Corporate
Trading Card Scalper|0|2|4|Foreigner|retired=1
Transition|-1||2|Progressive Conspiracy
TV Ad|3||2|Corporate
UFC Announcer|2|2|2|Corporate
Unalive Vest|-4||1|Fascist Foreigner
Unhoused|-4|1|2|Foreigner Citizen
Union Worker|2|2|1|Corporate Citizen
Vaccination Station|-1||2|Corporate Progressive
Vampiric Recycler|0|2|2|Corporate Fascist|retired=1
Victim|-3|3|2|Progressive
Victim Blamer|0|2|1|Child
Viking|-3|3|3|Fascist
Voter|1|1|0|Citizen|starter=2,pos=3
Voter Fraud|-1||1|Fascist Conspiracy
Voter ID|-2||2|Fascist
Weather|3||1|Conspiracy|retired=1
Weed|1||0|Progressive Conspiracy
Wiki Leaks|2|2|1|Conspiracy
Mafia for Hire|0|3|2|Corporate
Private Island Manager|-2|1|2|Corporate Conspiracy
Monkey Chimera|1|2|1|Corporate Conspiracy
Lobbyist|-2|2|1|Corporate
Cartel|-4|2|4|Foreigner
Black Squares Matter|0||1|Progressive
Chemtrails|0||1|Conspiracy
Deep State|-2||2|Conspiracy|retired=1
UFO|-3|3|4|Foreigner Conspiracy
Inside Trader|-1|0|3|Corporate
Pump and Dump|-2||1|Corporate
Prophecy|3||3|Conspiracy
Wall Street Wolf|-4|4|2|Corporate
Luigi|2|3|2|Child
Paranoia|1||3|Cabal Parasite|retired=1
Insurance CEO|-3|0|2|Corporate
Militia|-1|2|0|Citizen|campaign=1
PEPE|4|2|2|Child
Foreign Advisory|-2|3|2|Foreigner
AI OVERLORDS|0|1|5|Progressive Parasite
Canvasser|0|2|2|Progressive`;

const PCOLORS=['#e5533d','#3d8fe5','#3fc46c','#e5c33d'];
const DISTRICT_NAMES=['Capital','Heartland','Coast']; // GUESS
// A card whose printed name was corrected keeps its old id (art file, learned AI rows, saved games).
const ID_KEEP={'russian-bot-farm':'russain-bot-farm','chinese-businesswoman':'chinese-businessman','confederate-statue':'supreme-commander','russian-bot':'brat','foreign-aids':'foreign-aid','macro-plastics-holding-red-40':'red-40'};
// Data a player saved under a card's old printed name (card editor edits, notes, images, test hand) is moved to the new name.
const OLD_NAMES={'Chinese Businessman':'Chinese Businesswoman','Supreme Commander':'Confederate Statue','Brat':'Russian Bot','Foreign Aid':'Foreign AIds','Red-40':'Macro Plastics Holding Red-40'};
const newName=n=>OLD_NAMES[n]||n;
function renameKeys(o){for(const [a,b] of Object.entries(OLD_NAMES))if(o&&Object.prototype.hasOwnProperty.call(o,a)){if(!Object.prototype.hasOwnProperty.call(o,b))o[b]=o[a];delete o[a]}return o}
const slug=n=>{const s=n.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');return ID_KEEP[s]||s};

const CARDS={};
RAW.split('\n').forEach(line=>{
  const [name,pop,atk,cost,fac,flags]=line.split('|');
  CARDS[slug(name)]={name,pop:+pop,atk:atk===''?null:atk==='*'?'*':+atk,cost:cost===''?null:+cost,factions:fac.split(' '),img:`cards/${slug(name)}.webp`};
  // Optional 6th column: card flags. starter=N (copies in every starting deck), pos=deck order, token=1 (never in the shop; created by effects), retired=1 (removed from the game: kept only so old puzzles and saves still load).
  (flags||'').split(',').filter(Boolean).forEach(f=>{const [k,v]=f.split('=');CARDS[slug(name)][k==='pos'?'starterPos':k]=+v});
});
const C=id=>CARDS[id];

/* Card abilities come from data/rules.js and the Card editor (engine.js). */
const STARTER_IDS=Object.keys(CARDS).filter(k=>CARDS[k].starter).sort((a,b)=>CARDS[a].starterPos-CARDS[b].starterPos);
const STARTER=STARTER_IDS.flatMap(k=>Array(CARDS[k].starter).fill(k)); // from Colin
const TOKEN_IDS=Object.keys(CARDS).filter(k=>CARDS[k].token);const TOKEN_ID=TOKEN_IDS[0]; // default token created by createCard
const ALL_IDS=Object.keys(CARDS).filter(k=>!/back/i.test(k)&&!CARDS[k].campaign&&!CARDS[k].retired); // campaign: cards only the campaign uses (Militia)
const shopCost=(id,i)=>G&&G.sandbox?0:G&&G.campaign?campaignPrice(id,i):C(id).cost; // i = index in G.shop (campaign: each slot has its own price)
const SHOP_POOL=Object.keys(CARDS).filter(k=>!CARDS[k].starter&&!CARDS[k].token&&!CARDS[k].campaign&&!CARDS[k].retired);

// The 28 real policies (from Colin's Canva). Colour = faction; colour sets what a sold corporation yields.
const ICON={money:'icons/money.png',vote:'icons/vote.png',pop:'icons/pop.png',atk:'icons/atk.png',corp:'icons/corp.png'};
const ic=k=>`<img class="ic" src="${ICON[k]}" alt="${k}">`;
const VP_DEFAULT=15; // VP needed to win, chosen on the setup screen (Colin: default 15)
const vpWin=()=>(typeof G!=='undefined'&&G&&G.vpWin)||VP_DEFAULT;
// Held votes a local election costs: the base, G.localBase (a Debug menu choice, 1 to 5; anything else counts as 1). G.localRising
// (a second one, off by default): each further one a player wins in the same Election costs 1 more (n = how many they already won in it).
// G.oldRules is set only for a player-made puzzle published before the 1-vote price (see position.js): it keeps 2 votes each, and
// an overthrow with 2 more Districts than anyone else.
const localCost=(n=0)=>{const g=typeof G!=='undefined'&&G||{},b=g.localBase;return g.oldRules?2:(Number.isInteger(b)&&b>=1&&b<=5?b:1)+(g.localRising?n:0)};
const localTotal=k=>{let t=0;for(let n=0;n<k;n++)t+=localCost(n);return t}; // the price of k local elections together
const localMax=(votes,most)=>{let k=0;while(k<most&&localTotal(k+1)<=votes)k++;return k}; // how many of at most `most` the votes pay for
const overthrowNeed=others=>G.oldRules?others+2:G.districts.length; // Districts needed to overthrow; others = the most any opponent controls
const votesText=n=>`${n} vote${n===1?'':'s'}`;
// Policies (text, colour, corporation yield, rules) are data: data/policies.js (POLICIES, NO_POLICY, PFAC); their abilities run through the same rule machinery as cards (engine.js).

const fill=t=>t.replace(/\{(\w+)\}/g,(_,k)=>ic(k));
function polYield(p){return p.yield||PFAC[p.f].yield}
function yieldText(p){const y=polYield(p);if(!y)return '—';const k=y.res==='votes'?'vote':y.res;return `${y.n>1||y.res==='pop'||y.res==='votes'?y.n+' ':''}${ic(k)}`}
// Prompt controls that live on the policy bar of the District whose policy is asking: a short hint, and Skip / Cancel / Yes + No in the bar's corner.
function polPromptHTML(t){
  const hint=t.kind==='yesno'?(t.hint||''):(t.kw?`Click a card to ${t.kw}`:(t.kind==='card'?'Click a highlighted card':''));
  const b=(l,v,tt,cl='')=>`<button class="polskip ${cl}" onclick="event.stopPropagation();pickTarget(${v})" title="${tt}">${l}</button>`;
  const btns=t.kind==='yesno'?b('Yes',true,'Yes (Y)')+b('Skip',false,'Skip: do nothing (N, Esc)'):(t.cancel?b('Skip',null,'Skip: do nothing (Esc)'):'');
  return `<span class="polhint" title="${esc(hint)}">${esc(hint)}</span><span class="polbtns">${btns}</span>`}
function policyHTML(p,act,skip){return `<div class="polbox${act?' policy-act':''}" style="background:${PFAC[p.f].bg}" title="${esc(p.text.replace(/\{(\w+)\}/g,'$1'))}"><span>${fill(esc(p.text))}</span><span class="py" title="Corporation Activate here: gain this">${ic('corp')}→${yieldText(p)}</span>${skip||''}</div>`}
function policyText(p){return p.text.replace(/\{(\w+)\}/g,(_,k)=>({money:'$',vote:'votes',pop:'popularity',atk:'Attack',corp:'corporations'}[k]))}
function rewardText(r){return Object.entries(r).map(([k,v])=>k==='money'?`$${v}`:`${v} ${k==='pop'?'popularity':k}`).join(', ')}
const RES_NAME={money:'$',votes:'vote',pop:'popularity',draw:'card'};
let _facBusy=false;
function factionsOf(c){if(hasAllTypes(c))return ALL_TYPES.slice();const f=[...def(c).factions];if(!c.silenced)[...(c.extraFac||[]),...(c.extraFacTurn||[])].forEach(x=>{if(!f.includes(x))f.push(x)});if(!_facBusy&&typeof modList==='function'&&inPlay(c)){_facBusy=true;try{for(const [s,a] of modList('gainFaction'))if(pApplies(s,a,c)){const g=modFaction(s,a);if(g&&!f.includes(g))f.push(g)}}finally{_facBusy=false}}
  // Deepfake: every card of a faction has all types. Decided from the types found above, without this grant, so it cannot loop.
  if(typeof modList==='function'&&inPlay(c)&&c.faceUp&&modList('typesAll').some(([s,a])=>s!==c&&f.includes(a.faction)))return ALL_TYPES.slice();return f}


/* ============================================================
   STATE + HELPERS
   ============================================================ */
let G=null,UID=0;
const $=s=>document.querySelector(s);
const rnd=n=>Math.floor((globalThis.RACE_RND||Math.random)()*n); // RACE_RND: seeded, only while a player-made puzzle runs
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function mk(id,owner){return {uid:++UID,id,owner,atkMod:0,votes:0,silenced:false,activated:false,faceUp:false,fresh:false,keep:false}}
const def=c=>c.kind==='policy'?POLDEFS[c.pid]:CARDS[c.id];
const isUnit=c=>def(c).atk!=null;
function districtOf(c){return c.kind==='policy'?c.district:G.districts.findIndex(d=>d.cards.includes(c))}
function inPlay(c){return districtOf(c)>=0}
function baseAtk(c){const d=def(c);if(d.atkFn&&!c.silenced)return d.atkFn(c);return d.atk==='*'?0:d.atk}
function atkOf(c){if(!isUnit(c))return 0;const pa=persistAtk(c);let v=(pa.set!=null?pa.set:baseAtk(c))+(pa.noBonus&&c.atkMod>0?0:c.atkMod);
  if(atkToVotes(c))v+=Math.min(0,pa.plus);else{v+=pa.plus;if(pa.dbl)v*=2**pa.dbl}return Math.max(0,v)}
/* Education Camp (mod atkToVotes): a unit in such a District that would gain Attack gains that many votes instead.
   EVERY place that adds Attack goes through gainAtk; Attack from a continuous bonus of another card (doubling, +N) is turned into votes by campSync.
   c.campVotes = votes on the card that came from this (they stay; they are not Panther's "+1 Attack per vote"); c.campGot = continuous bonus already converted. */
function atkToVotes(c){return !!(G&&G.districts&&isUnit(c))&&typeof distMods==='function'&&distMods('atkToVotes',districtOf(c)).length>0}
function campGain(c,n){c.campVotes=(c.campVotes||0)+n;log(`${def(c).name} would gain ${n} Attack and gains ${n} vote(s) instead (${def(distMods('atkToVotes',districtOf(c))[0][0]).name}).`);addVotes(c,n)}
// Returns true when the card's Attack counter really changed.
function gainAtk(c,n){if(n>0&&inPlay(c)&&atkToVotes(c)){campGain(c,n);return false}c.atkMod+=n;return true}
function campSync(){if(!G||!G.districts)return;for(const D of G.districts)for(const c of D.cards){if(!c.faceUp||!atkToVotes(c))continue;
  const pa=persistAtk(c),v=(pa.set!=null?pa.set:baseAtk(c))+c.atkMod;const b=Math.max(0,(v+pa.plus)*2**pa.dbl)-Math.max(0,v+Math.min(0,pa.plus));
  if(b<=0){c.campGot=0;continue}const k=b-(c.campGot||0);if(k>0){c.campGot=b;campGain(c,k)}}}
// A card never shows or gives fewer than 0 votes. c.votes = vote counters on it; c.vLost = printed/persistent votes removed from it, which stay removed for this stay in play.
function votesOn(c){return Math.max(0,(c.votes||0)+Math.max(0,staticVotes(c)-(c.vLost||0)))}
// Remove up to k votes (counters first, then printed ones). Returns how many were really removed.
function removeVotes(c,k){k=Math.max(0,Math.min(k,votesOn(c)));const own=Math.min(k,Math.max(0,c.votes||0));c.votes=(c.votes||0)-own;if(c.campVotes)c.campVotes=Math.min(c.campVotes,c.votes);if(k>own)c.vLost=(c.vLost||0)+k-own;return k}
function isEverywhere(c){if(!c.faceUp||c.silenced)return false;const r=def(c).rule;return !!selfHook(c,'countIn')}
// Is this card (a unit in play) "in" District d for counts, target filters and mass effects? Its physical District is districtOf(c).
function unitIn(c,d){const at=districtOf(c);return at===d||(d>=0&&at>=0&&isEverywhere(c))}
function cardsAt(d){const own=G.districts[d].cards;const extra=[];G.districts.forEach((x,i)=>{if(i!==d)x.cards.forEach(c=>{if(isEverywhere(c))extra.push(c)})});return extra.length?own.concat(extra):own}
// Attack that counts toward this District. Cards with the atkCounts hook (persistent "atkElsewhere") count in every other District instead of their own.
function atkElsewhere(c){if(!c.faceUp||c.silenced)return false;const r=def(c).rule;return !!selfHook(c,'atkCounts')}
function power(d,pi){let v=cardsAt(d).filter(c=>c.owner===pi&&c.faceUp&&!atkElsewhere(c)).reduce((s,c)=>s+atkOf(c),0);
  G.districts.forEach((D,i)=>{if(i!==d)D.cards.forEach(c=>{if(c.owner===pi&&atkElsewhere(c))v+=atkOf(c)})});return v}
// Popularity control: total printed popularity of a player's face-up cards in this District.
function popAt(d,pi){return cardsAt(d).filter(c=>c.owner===pi&&c.faceUp).reduce((s,c)=>s+(def(c).pop||0),0)}
// Overthrow: control all 3 Districts, unless something says you can't (mod noOverthrow).
function canOverthrow(p){if(G.campaign&&!G.campaign.features.overthrow)return false;return !allInPlay().some(c=>c.owner===p.idx&&selfHook(c,'canOverthrow'))}
function wouldOverthrow(p){const cnt=q=>G.districts.filter((_,i)=>controller(i)===q.idx).length;const mine=cnt(p);const others=Math.max(0,...G.players.filter(q=>q!==p).map(cnt));return mine>=overthrowNeed(others)&&canOverthrow(p)}
function controller(d){
  if(controlRule(d)==='pop'){
    const ps=G.players.filter(p=>cardsAt(d).some(c=>c.owner===p.idx&&c.faceUp));
    if(!ps.length)return null;const sc=ps.map(p=>popAt(d,p.idx));const m=Math.max(...sc);const t=ps.filter((p,i)=>sc[i]===m);return t.length===1?t[0].idx:null}
  let best=0,bp=null,tie=false;for(const p of G.players){const v=power(d,p.idx);if(v>best){best=v;bp=p.idx;tie=false}else if(v===best&&v>0)tie=true}return tie?null:bp}
function order(start){const n=G.players.length;return Array.from({length:n},(_,i)=>G.players[(start+i)%n])}
// the local player is named "You": "You wins" -> "You win"
const YOU_V={wins:'win',loses:'lose',plays:'play',gains:'gain',takes:'take',draws:'draw',pays:'pay',buys:'buy',discards:'discard',keeps:'keep',reveals:'reveal',activates:'activate',uses:'use',puts:'put',kills:'kill',passes:'pass',becomes:'become',controls:'control',places:'place',shuffles:'shuffle',swaps:'swap',wagers:'wager',gets:'get',moves:'move',returns:'return',concedes:'concede',has:'have',is:'are',steals:'steal',loots:'loot',bribes:'bribe',spends:'spend',sells:'sell',votes:'vote',elects:'elect'};
function youv(s){return typeof s==='string'?s.replace(/\bYou (\w+)\b([^.;]*?) and (\w+)\b/g,(m,v,mid,v2)=>'You '+(YOU_V[v]||v)+mid+' and '+(YOU_V[v2]||v2)).replace(/\bYou (\w+)\b/g,(m,v)=>YOU_V[v]?'You '+YOU_V[v]:m):s}
function log(m){if(!G.sim)m=youv(m);if(G.campaign){m=m.replace(/\bYou's\b/g,'Your');if(m.startsWith('You '))m=m.replace(/\btheir (discard|deck)\b/g,'your $1')}G.log.unshift(m);if(G.sim){if(G.log.length>400)G.log.length=200;return}sfxLog(m);renderLog()}
function cardLabel(c){const p=G.players[c.owner];const d=districtOf(c);
  if(!c.faceUp&&d>=0)return `${p.name}'s face-down card in ${G.districts[d].name}`;
  if(p.classified.includes(c))return `${p.name}'s Classified card`;
  return `${p.name}'s ${def(c).name}${d>=0?' in '+G.districts[d].name:''}`}
function autoEntrenched(c){const e=def(c).entrenched;return !!(e&&!c.silenced&&inPlay(c)&&c.faceUp&&e(c))}
function staysEntrenched(c){
  if(stripsEntrench(c))return false;
  if(c.silenced)return false;
  return autoEntrenched(c)||((c.keep||c.entX>0)&&!c.silenced)||persistEntrench(c)}

// R3: the ONE helper every effect that reads or uses the top of a deck goes through. If the deck has fewer than n cards, the discard pile is shuffled
// and put UNDER the cards still in the deck (the cards already in the deck stay on top). Returns how many cards the deck has afterwards.
function ensureDeck(p,n=1){if(p.deck.length<n&&p.discard.length){p.discard.forEach(c=>{delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy});p.deck=[...shuffle(p.discard),...p.deck];p.discard=[];log(`${p.name} shuffles their discard pile into their deck.`)}return p.deck.length}
function topCard(p){ensureDeck(p,1);return p.deck[p.deck.length-1]}
function drawCards(p,n){let got=0;for(let i=0;i<n;i++){const c=topCard(p);if(!c)break;p.deck.pop();delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;c.__from='deck';c.__sil=false;p.hand.push(c);zoneMoved(c,'hand');got++}return got}
// When a card leaves play it remembers its state (c.prev), so later effects can use it (e.g. the votes it had).
function removeCard(c){c.zgen=(c.zgen||0)+1;c.__from=zoneKey(c);c.rev=null;delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;c.leftAtk=c.__from==='play'?atkOf(c):null;if(c.__from==='play')c.prev={votes:votesOn(c),atk:atkOf(c),atkMod:c.atkMod||0,factions:factionsOf(c),district:districtOf(c),entrenched:typeof staysEntrenched==='function'?!!staysEntrenched(c):false,activated:!!c.activated,owner:c.owner,round:G.round};c.__sil=!!c.silenced;if(G.limbo){const i=G.limbo.indexOf(c);if(i>=0){G.limbo.splice(i,1);return}}for(const d of G.districts){const i=d.cards.indexOf(c);if(i>=0){d.cards.splice(i,1);return}}const p=G.players[c.owner];for(const z of ['hand','classified','discard','deck','purged']){const i=p[z].indexOf(c);if(i>=0){p[z].splice(i,1);return}}}
function resetCard(c){delete c.retTo;delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;Object.assign(c,{vSpent:false,entGiven:false,entGrant:null,vars:{},cants:{},extraFac:[],extraFacTurn:[],atkMod:0,votes:0,vLost:0,campVotes:0,campGot:0,silenced:false,activated:false,usedAct:null,exclUsed:false,grantUsed:false,grantRound:0,faceUp:false,fresh:false,keep:false,entX:0,acts:0,played:0})}
function onPlayed(c,d){
  c.played=G.round;
  const ex=entXOf(def(c).rule);if(ex)c.entX=Math.max(c.entX||0,ex);if(typeof applyEntrenchGrants==='function')applyEntrenchGrants();
  SFX_CARD=c;try{fireEvent('played',{card:c,by:c.owner})}finally{SFX_CARD=null}
  if(c.__from==null)c.__from='hand';zoneMoved(c,'play');
  votesEntered(c); // (before the enter hooks: votes they add are gains)
  onEnterHere(c,d); // District rules (enter hook): policies like "Units played here gain +1 Attack"
}
function canPlayHere(p,d){return canPlayLimit(p,d)}
async function placeVotes(p,n,why,cur){// cur: policy-sourced vote, placed with the vote on the cursor (same as the popularity bonus vote) instead of a banner prompt
  const a0=G.actor;G.actor=p.idx;try{
  for(let i=0;i<n;i++){
    let t;
    if(!p.ai&&!G.sim){render();popBonusToast(p,'up',{cursorOnly:!cur});try{t=await chooseCard(`${esc(p.name)}: place 1 vote${why?' ('+why+')':''} on one of your cards in play.`,c=>c.owner===p.idx&&c.faceUp,{bare:true,kw:'Vote'})}finally{popTagClear()}}
    else t=await chooseCard(`${esc(p.name)}: place 1 vote${why?' ('+why+')':''} on one of your cards in play.`,c=>c.owner===p.idx&&c.faceUp,{auto:true});
    if(t){log(`${p.name} places a vote on ${def(t).name}${why?' ('+why+')':''}.`);addVotes(t,1)}else{log(`${p.name} has no card in play, so the vote${why?' ('+why+')':''} is lost.`);break}
  }}finally{G.actor=a0}
}
async function placeAtk(p,n,why){
  for(let i=0;i<n;i++){
    let t;const msg=`${esc(p.name)}: place +1 Attack${why?' ('+why+')':''} on one of your units in play.`,fl=c=>c.owner===p.idx&&c.faceUp&&isUnit(c);
    // R19: same style as vote placement: the +1 Attack token on the cursor and on the popularity bar (no long banner)
    if(!p.ai&&!G.sim){render();popBonusToast(p,'down',{cursorOnly:true});try{t=await chooseCard(msg,fl,{bare:true,kw:'+1 Attack'})}finally{popTagClear()}}
    else t=await chooseCard(msg,fl,{auto:true});
    if(t){if(gainAtk(t,1))log(`${p.name} places +1 Attack on ${def(t).name}${why?' ('+why+')':''}.`)}else log(`${p.name} has no unit for the Attack.`);
  }
}
function purge(c){const toDisc=((def(c).rule||{}).abilities||[]).some(a=>a.on==='persistent'&&a.mod==='purgeToDiscard')&&!(inPlay(c)&&c.silenced);if(inPlay(c)&&typeof hasCant==='function'&&hasCant(c,'leavePlay')){log(`${def(c).name} can't leave play.`);return}removeCard(c);resetCard(c);G.players[c.owner].purged.push(c);zoneMoved(c,'purge');log(`${def(c).name} is purged.`);fireEvent('purged',{card:c,by:G.actor!=null?G.actor:c.owner});if(toDisc){log(`${def(c).name} is put into the discard pile.`);discardCard(c)}}
function discardCard(c){removeCard(c);resetCard(c);G.players[c.owner].discard.push(c);zoneMoved(c,'discard')}
async function discardFromHand(c){const t=def(c).onDiscard;discardCard(c);if(t)await t(c)}
async function flushPending(){
  for(;;){
    campSync();popSettle();
    if(G.pending.length){const q=G.pending.shift();await q.fn(q.c);render();continue}
    if(G.popQ.length){const q=G.popQ.shift();await popBonus(q.p,q.kind,q.net);continue}
    break;
  }
}
// campaign flag popularity off: it never changes for anyone (addPop does nothing), so no bonuses and no -10 lock; bots give it no weight
const popOff=()=>!!(G&&G.campaign&&!G.campaign.features.popularity);
function addPop(p,n){
  if(!n||popOff())return;
  if(p.popStart==null){p.popStart=p.pop;p.upop=p.pop}
  p.pop=Math.max(-10,Math.min(10,p.pop+n));p.net+=n;if(p.pop<=-10)p.hit10=true;   // R12: reaching -10 at any moment locks this turn's vote pickup (reset at Upkeep)
  // Bonuses compare the NET change this turn (uncapped running value minus the start-of-turn baseline, so they still work at the
  // -10/10 ends). They are NOT checked here: all popularity changes of one event (e.g. every card flipping in the Reveal step, or all
  // parts of one card ability) are applied first, then popSettle() checks once, so one event gives at most one of the two bonuses.
  p.upop=(p.upop??p.popStart)+n;
  p.popDirty=true;
}
// Check the popularity bonuses once, after a batch of simultaneous popularity changes has been fully applied.
function popSettle(){
  for(const p of G.players){
    if(!p.popDirty)continue;p.popDirty=false;
    const net=(p.upop??p.pop)-(p.popStart??p.pop);
    if(net>=3&&!p.upHit){p.upHit=true;G.popQ.push({p,kind:'up',net})}
    else if(net<=-3&&!p.downHit){p.downHit=true;G.popQ.push({p,kind:'down',net})}
  }
}
let POPTAG=null,POPCUR=null,POPMX=null,POPMY=null;
if(typeof document!=='undefined')document.addEventListener('mousemove',e=>{POPMX=e.clientX;POPMY=e.clientY;popCurMove()},true);
function popCurMove(){const c=POPCUR;if(!c)return;if(POPMX==null){c.style.display='none';return}c.style.display='block';c.style.transform=`translate(${POPMX+14}px,${POPMY+14}px)`}
function popCurClear(){if(POPCUR){POPCUR.remove();POPCUR=null}}
function popTagPlace(){
  const t=POPTAG;if(!t)return;
  if(!t.el.isConnected)document.body.appendChild(t.el);
  const bar=document.querySelector(`.pbar[data-pi="${t.p.idx}"]`);if(!bar)return;
  const r=bar.getBoundingClientRect();if(!r.width&&!r.height)return;
  if(POPCUR&&!POPCUR.isConnected)document.body.appendChild(POPCUR);
  t.el.style.left=Math.max(70,Math.min(innerWidth-70,r.left+r.width/2))+'px';t.el.style.top=Math.max(4,r.top-8)+'px';
}
function popCursor(kind,n){popCurClear();const ci=document.createElement('div');ci.className='popcursor '+kind;ci.innerHTML=`<img alt="" src="${kind==='up'?ICON.vote:ICON.atk}" style="width:100%;height:100%">${n>1?`<b style="position:absolute;right:-8px;bottom:-6px;background:#1b1206;color:#ffd25a;border:1px solid #8a6a32;border-radius:9px;padding:0 5px;font:700 13px system-ui">${n}</b>`:''}`;document.body.appendChild(ci);POPCUR=ci;popCurMove()}
function popBonusToast(p,kind,o){
  popTagClear();
  if(G.sim||typeof document==='undefined')return;
  if(!p.ai)popCursor(kind,(o&&o.n)||1);
  if(o&&o.cursorOnly)return;   // R19: only the icon on the cursor (no popularity-bar tag)
  const el=document.createElement('div');el.className='popbonus '+kind;
  el.innerHTML=`<span>+1</span><img src="${kind==='up'?ICON.vote:ICON.atk}" alt="">`;
  document.body.appendChild(el);POPTAG={el,p};popTagPlace();
}
function popTagClear(){popCurClear();if(POPTAG){POPTAG.el.remove();POPTAG=null}}
async function popBonus(p,kind,net){
  render();popBonusToast(p,kind);
  try{
  if(kind==='up'){
    const t=await chooseCard(`${esc(p.name)} has net popularity +${net} this turn: place 1 vote on any card in play.`,c=>c.faceUp&&(G.players.length>2||c.owner===p.idx),{bare:true,kw:'Vote'});   // R15: 1v1: only your own cards
    if(t){log(`Net popularity ${fmtNet(net)} this turn: ${p.name} gains +1 vote, placed on ${cardLabel(t)}.`);addVotes(t,1)}else log(`Net popularity ${fmtNet(net)} this turn: ${p.name} gains +1 vote, but has no card in play for it, so it is lost.`)
  }else{
    const t=await chooseCard(`${esc(p.name)} has net popularity ${fmtNet(net)} this turn: place +1 Attack on any unit in play.`,c=>c.faceUp&&isUnit(c)&&(G.players.length>2||c.owner===p.idx),{bare:true,kw:'+1 Attack'});
    if(t){if(gainAtk(t,1))log(`Net popularity ${fmtNet(net)} this turn: ${p.name} gains +1 Attack, placed on ${cardLabel(t)}.`)}else log(`Net popularity ${fmtNet(net)} this turn: ${p.name} gains +1 Attack, but there is no unit in play.`);
  }
  }finally{popTagClear()}
  render();
}
function createCorp(p,d){const D=G.districts[d];if(corpCap(d)<=0){log(`No corporations can be created in ${D.name}.`);return}if(D.corps.length>=corpCap(d)){log(`${D.name} has no free corporation slot.`);return}D.corps.push({kind:'corp',owner:p.idx,val:1,used:false});log(`${p.name} creates a corporation in ${D.name}.`);fireEvent('corpCreated',{corp:D.corps[D.corps.length-1],d,owner:p.idx,by:p.idx})}
function give(p,r,why){for(const [k,v] of Object.entries(r)){if(k==='money')p.money+=v;else if(k==='votes')G.pending.push({c:null,fn:()=>placeVotes(p,v,why)});else if(k==='pop')addPop(p,v);else if(k==='draw')drawCards(p,v)}log(`${p.name} gains ${rewardText(r)}${why?' ('+why+')':''}.`)}
function drawPolicy(){if(!G.policyDeck.length){G.policyDeck=shuffle(G.policyDiscard);G.policyDiscard=[]}return G.policyDeck.pop()}
function drawShop(){if(!G.shopDeck.length){if(!G.shopDiscard.length)return null;G.shopDeck=shuffle(G.shopDiscard);G.shopDiscard=[]}return G.shopDeck.pop()}
// Shop piles: $1, $2 and $3+ (k=3 means 3 or more).
const costIs=(c,k)=>k>=3?c>=3:c===k;
function drawShopCost(cost){const f=()=>{for(let i=G.shopDeck.length-1;i>=0;i--)if(costIs(C(G.shopDeck[i]).cost,cost))return G.shopDeck.splice(i,1)[0];return null};let c=f();if(c==null&&G.shopDiscard.some(id=>costIs(C(id).cost,cost))){G.shopDeck=shuffle([...G.shopDeck,...G.shopDiscard]);G.shopDiscard=[];c=f()}return c}
// The shop always has a $1, a $2 and a $3+ card (when any are left); the other slots are random.
function refillShop(){if(G.campaign)return;G.shopDiscard.push(...G.shop);G.shop=[];const n=2*G.players.length;for(const k of [1,2,3]){const c=drawShopCost(k);if(c!=null)G.shop.push(c)}while(G.shop.length<n){const c=drawShop();if(!c)break;G.shop.push(c)}fillSlots()}
function fillSlots(){if(!G.districts||G.campaign)return;G.districts.forEach(d=>{const h=slotRule(d.idx).n;d.slot=d.slot||[];while(d.slot.length>h)G.shopDiscard.push(d.slot.pop());while(d.slot.length<h){const c=drawShop();if(!c)break;d.slot.push(c)}})}
// Who may buy from a District's held shop cards: its controller at the END OF THE PLAY PHASE (R14; snapshot G.ctlTurn taken when the Phase end starts).
function slotCtl(d){return G.ctlTurn&&G.ctlTurn[d]!==undefined?G.ctlTurn[d]:controller(d)}
function slotClick(d,i){const D=G.districts[d];const id=D.slot[i];
  if(G.ui.mode==='buy'&&slotRule(d).buy&&slotCtl(d)===G.ui.p&&C(id).cost<=curP().money)endStep({d,i});else showCard(id)}
// Designer rule: a bought printed-Foreigner card goes into the buyer's discard pile; everything else (including all-types cards) goes on top of the deck.
function buyDest(c){return def(c).factions.includes('Foreigner')?'discard':'top'}// printed Foreigner only; cards that merely count as Foreigner (all-types, gained factions) go on top of the deck
function placeBought(p,c){const z=buyDest(c);if(z==='discard')p.discard.push(c);else{c.__publicTop=G.round;p.deck.push(c)}c.__from='shop';zoneMoved(c,z);return z}
async function buyCard(p,i){const fx0=G.__fx;G.__fx=null;try{return await buyCardNow(p,i)}finally{G.__fx=fx0}} // buying (and its costs) is not a card effect that moves cards
async function buyCardNow(p,i){const id=G.shop[i];const price=shopCost(id,i);if(G.campaign&&(!campaignCanBuy(p)||!id||p.money<price))return false;const c=mk(id,p.idx);if(!G.sandbox&&!(await payBuyCost(p,c)))return false;if(!G.sandbox){if(G.campaign){campaignTake(i);campaignTag(c,p)}else G.shop.splice(G.shop.indexOf(id),1);p.money-=G.campaign?price:C(id).cost}const z=placeBought(p,c);log(`${p.name} buys ${C(id).name} for $${price} (${z==='discard'?'into discard':'on top of deck'}).`);await afterBuy(p,c);fireEvent('bought',{card:c,by:p.idx});return true}
const bigImg=id=>`<div class="insp"><div class="big" style="background-image:url('${C(id).img}')"></div></div>`;

/* ---------- modal helpers ---------- */
function choose(title,options,{html='',opaque=false,pos='',ai=null,pick=null,auto=false}={}){// ai: descriptor for the AI players ({kind, harm, ...}); ignored for humans
  // Never replace a prompt that is still open: its promise would never resolve and the game would freeze
  // (e.g. clicking a card to look at it while "Activate / Not now" is up). Wait until the open one is closed.
  // auto: a prompt with a single option is not shown (nothing to decide). pick: click the answer on the table (see pickPrompt).
  if(auto&&options.length===1&&!options[0].disabled)return Promise.resolve(options[0].value);
  if(G&&G.campaign)title=youv(title); // the player is "You": "You draws a policy" -> "You draw a policy"
  if(pick&&G&&!G.sim&&G.players&&$('#game')&&!$('#game').hidden)return pickPrompt(title,options,pick,{html,opaque,pos,ai});
  return new Promise(res=>{const open=()=>{const m=$('#modal');if(m&&!m.hidden){setTimeout(open,60);return}show(res)};open()});
  function show(res){
    const m=$('#modal');m.className=opaque?'opaque':'';hideZoom();dockPos();
    m.innerHTML=`<div class="box"><h3>${title}</h3><div class="opts"></div><div class="mhtml">${html}</div></div>`;
    const o=m.querySelector('.opts');
    options.forEach(op=>{const b=document.createElement('button');b.innerHTML=op.label;if(op.primary)b.className='primary';b.disabled=!!op.disabled;if(op.loc!=null)b.dataset.loc=op.loc;b.onclick=()=>{const ti=m.querySelector('input[data-ans]');window.__chooseText=ti?ti.value:'';m.hidden=true;m.innerHTML='';res(op.value)};o.append(b)});
    m.hidden=false;
    {const ti=m.querySelector('input[data-ans]');if(ti){const nm=(ti.getAttribute('data-names')||'').split('|').filter(Boolean);if(nm.length){let dl=document.getElementById('cardNameListMine');if(dl)dl.remove();dl=document.createElement('datalist');dl.id='cardNameListMine';dl.innerHTML=nm.map(n=>`<option value="${esc(n)}">`).join('');document.body.append(dl);ti.setAttribute('list','cardNameListMine')}}}
    {const ti=m.querySelector('input[data-ans]');if(ti){ti.focus();ti.onkeydown=e=>{if(e.key==='Enter'){const pb=o.querySelector('button.primary');if(pb)pb.click()}}}}
    }
}
// One docked position for every prompt: centered, just above the hand (--dock = gap from the window bottom to the top of the player's area).
function dockPos(){const h=document.querySelector('#me');const g=$('#game');let v=10;if(h&&g&&!g.hidden&&h.offsetParent){const r=h.getBoundingClientRect();if(r.top>0&&r.top<innerHeight)v=Math.round(innerHeight-r.top+8)}document.documentElement.style.setProperty('--dock',v+'px')}
addEventListener('resize',dockPos);
const yesno=t=>choose(t,[{label:'Yes',value:true,primary:true},{label:'No',value:false}]);
let TMX=null,TMY=null;
// Card-sourced target choice: red arrow from the source card to the cursor (replaces the banner).
function drawTgtArrow(){
  let svg=document.getElementById('tgtarrow');const t=G&&G.target;
  if(!t||t.src==null||!tgtMine()||G.sim){if(svg)svg.remove();return}
  if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='tgtarrow';svg.innerHTML='<defs><marker id="ah2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ff5a5a"/></marker></defs><path stroke="#ff5a5a" stroke-width="4" fill="none" stroke-linecap="round" marker-end="url(#ah2)" opacity=".9"/><text font-size="14" font-weight="700" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke" text-anchor="start"></text>';document.body.append(svg)}
  const el=document.querySelector(`[data-uid="${t.src}"]`),p=svg.querySelector('path');
  if(!el){p.removeAttribute('d');return}
  const r=el.getBoundingClientRect(),a=[r.left+r.width/2,r.top+r.height/2],b=TMX==null?a:[TMX,TMY];
  const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2-Math.min(120,Math.abs(a[0]-b[0])*.25+40);
  p.setAttribute('d',`M${a[0]},${a[1]} Q${mx},${my} ${b[0]},${b[1]}`);
  const tx=svg.querySelector('text');if(tx)tx.textContent=''}
document.addEventListener('mousemove',e=>{TMX=e.clientX;TMY=e.clientY;if(G&&G.target&&G.target.src!=null)drawTgtArrow()});
document.addEventListener('contextmenu',e=>{if(G&&!G.sim&&G.target&&G.target.src!=null&&tgtMine()){e.preventDefault();tgtDismiss()}},true);
// A target prompt may offer None (t.optional: answer null) and, separately, Cancel (t.back: answer BACK, takes the Activate back). t.cancel = it offers either one.
const BACK='__back';
function tgtDismiss(){const t=G&&G.target;if(t&&t.cancel)pickTarget(t.back?BACK:null)} // Esc / right-click: Cancel when offered, otherwise None
function tgtButtons(t){return (t.optional?`<button onclick="pickTarget(null)"${t.back?'':' title="Esc"'}>${esc(t.noneLabel||'None')}</button>`:'')+(t.back?`<button onclick="pickTarget('__back')" title="Esc">Cancel</button>`:'')}
function pickTarget(v){const t=G.target;if(!t)return;if(!tgtAllowed())return;if((v==null&&!t.optional)||(v===BACK&&!t.back))return;/* a required prompt can't be declined */G.target=null;hidePview();render();drawTgtArrow();t.res(v)}
// Who may answer the open target prompt: everyone in hot-seat; online, the host does not click for a guest's seat.
function tgtAllowed(){if(typeof NET!=='undefined'&&NET.role==='host'&&typeof isRemote==='function'&&typeof decider==='function'&&isRemote(decider())&&!window.__fromGuest)return false;return true}
// The target prompt is shown to the player who has to answer it (guests only see it on their own turn).
function tgtMine(){const t=G&&G.target;if(!t)return false;if(G.netGuest&&typeof NET!=='undefined'){const a=G.actor!=null?G.actor:(G.ui&&G.ui.p);return a===NET.seat}if(typeof NET!=='undefined'&&NET.role==='host'&&typeof isRemote==='function'&&typeof decider==='function'&&isRemote(decider()))return false;return true}
const tgtOkCard=c=>{const t=G&&G.target;return !!(t&&t.kind==='card'&&t.ok.has(c.uid)&&tgtMine())};
function tgtCard(uid){const c=findCard(uid);if(c&&G.target&&G.target.kind==='card'&&G.target.ok.has(uid))pickTarget(c)}
function tgtPlayer(i){const t=G.target;if(t&&t.kind==='player'&&t.okP.has(i))pickTarget(G.players[i])}
function tgtCorp(d,k){const t=G.target;if(t&&(t.kind==='corp'||(t.kind==='card'&&t.corpVals))&&t.okC[d+','+k]!=null){const i=t.okC[d+','+k];pickTarget(t.corpVals?t.corpVals[i]:i)}}
// Valid targets that sit in one pile (discard / purged / classified / deck).
const tgtInPile=(p,z)=>{const t=G.target;return t&&t.kind==='card'&&tgtMine()?p[z].filter(c=>t.ok.has(c.uid)):[]};
function tgtPile(pi,z){
  const p=G.players[pi];const cs=tgtInPile(p,z);if(!cs.length)return;
  const top=p.deck[p.deck.length-1];
  if((z==='deck'&&cs.length===1&&cs[0]===top)||(z==='classified'&&cs.length===1&&!canSee(cs[0],G.viewer))){pickTarget(cs[0]);return}
  openPile(pi,z)}
function tgtClassified(pi){tgtPile(pi,'classified')}
// "List" fallback: the old menu, for when clicking is awkward.
function tgtList(){const t=G.target;if(!t||!t.__list||!tgtAllowed())return;const L=t.__list;G.target=null;hidePview();render();choose(L.title,L.options,{...L.o,pick:null}).then(v=>t.res(v))}
// A prompt whose answer is something on the table: cards (any zone), players, or corporations. Same answer value as the list.
function pickPrompt(title,options,pick,o){
  return new Promise(res=>{const go=()=>{
    if(!G||G.over){res(null);return}
    if(G.target||!$('#modal').hidden){setTimeout(go,60);return}
    const none=options.find(x=>!x.disabled&&x.value==null);
    const back=options.some(x=>x.value===BACK);
    const t={kind:'card',title,ok:new Set(),okP:new Set(),okC:{},cancel:!!none||back,optional:!!none,back,noneLabel:none?String(none.label).replace(/<[^>]*>/g,''):'None',list:true,res,__list:{title,options,o}};
    if(pick.yesno){t.kind='yesno';t.cancel=false;t.optional=false;t.back=false;t.hint=pick.hint||''}
    else if(pick.districts){t.kind='district';pick.districts.forEach(i=>t.ok.add(i));t.cancel=false;t.optional=true;t.noneLabel='Discard it';t.polPick=pick.policy;t.title='Choose a District for this policy'}
    else if(pick.players)t.kind='player',pick.players.forEach(q=>t.okP.add(q.idx));
    else if(pick.corps&&pick.cards){pick.cards.forEach(c=>t.ok.add(c.uid));pick.corps.forEach(([d,k],i)=>t.okC[d+','+k]=i);t.corpVals=pick.corpVals||null}   // units and corporations both clickable (Adderall)
    else if(pick.corps)t.kind='corp',pick.corps.forEach(([d,k],i)=>t.okC[d+','+k]=i);
    else (pick.cards||[]).forEach(c=>t.ok.add(c.uid));
    if(pick.pol!=null){t.dist=pick.pol;t.bare=true;t.kw=pick.kw||null}   // asked by a policy: the prompt lives on that District's policy bar
    else{const sr=pick.src!=null?pick.src:window.CURSRC;if(sr!=null){t.bare=true;t.src=sr;t.kw=window.CURKW||null;t.tok=window.CURTOK||null}}
    G.target=t;hideZoom();render()};go()});
}
function chooseDistrict(t,f=()=>true,ai=null){// ai: {kind:'district',harm,auto} for AI players; auto: skip the prompt when only one District is allowed
  const ok=new Set(G.districts.map((_,i)=>i).filter(f));
  if(!ok.size){log('No District is allowed here.');return Promise.resolve(null)}
  if(ai&&ai.auto&&ok.size===1)return Promise.resolve([...ok][0]);
  const src=window.CURSRC!=null?window.CURSRC:null;return new Promise(res=>{G.target={kind:'district',title:t,ok,cancel:false,res,src,bare:src!=null,kw:src!=null?(window.CURKW||null):null};hideZoom();render()});
}
async function choosePlayer(t,f=()=>true,ai=null,extra=[]){const ps=G.players.filter(f);if(!ps.length)return null;return choose(t,ps.map(p=>({label:esc(p.name),value:p})).concat(extra),{ai:ai||{kind:'player',harm:0},pick:{players:ps,undo:extra.some(o=>o.value===BACK)}})}
async function chooseCard(t,f,{classified=false,optional=false,ai=null,auto=false,bare=false,district=null,src=null,kw=null,cancel=false,noneLabel=null}={}){if(G&&G.campaign)t=youv(t);// ai: {kind:'target',harm,verb} for AI players; auto: a single valid card is taken without asking
  let cs=G.districts.flatMap(d=>d.cards);if(classified)G.players.forEach(p=>cs.push(...p.classified));
  {const hid=noChoose();cs=cs.filter(c=>!hid(c))}cs=cs.filter(f);if(!cs.length){log('No valid target.');return null}
  if(auto&&cs.length===1&&!optional)return cs[0];
  if(src==null&&district==null&&window.CURSRC!=null)src=window.CURSRC;if(src!=null)bare=true;
  return new Promise(res=>{G.target={kind:'card',title:t,ok:new Set(cs.map(c=>c.uid)),cancel:!!(optional||cancel),optional,back:!!cancel,...(noneLabel?{noneLabel}:{}),bare,src,dist:district,kw:kw||(src!=null?window.CURKW:null)||null,tok:src!=null?(window.CURTOK||null):null,res};hideZoom();render()});
}
function polGlow(d,ms=1200){if(!G||G.sim)return;G.polfx={d,until:Date.now()+ms};render();setTimeout(()=>{if(G&&G.polfx&&Date.now()>=G.polfx.until-20)render()},ms+40)}
const polActive=i=>{if(!G)return false;const t=G.target;if(t&&t.dist===i&&tgtMine())return true;return !!(G.polfx&&G.polfx.d===i&&Date.now()<G.polfx.until)};
// R4 Manipulate X (like MTG Surveil): the top X cards are revealed at once and the player makes ONE decision about all of them.
// DATA SHAPE (for the Pixi UI). While the decision is open, G.manip = {p:<player idx>, n:<cards shown>, cards:[{i,uid,id,name,img},...]}
//   cards[0] is the current top of the deck (i = position, 0 = top). The decision is answered with
//     {discard:[i,...], keep:[i,...]}   i = position in G.manip.cards (0 = top)
//     discard: those cards go to the discard pile (their "when discarded" triggers fire, top to bottom).
//     keep:    the cards that stay on top, in the order wanted: keep[0] becomes the new top card.
//   A card in neither list is kept, after the listed ones, in its old order. {} keeps everything as it is.
//   A UI answers by calling manipDone(answer) (the fallback modal's Done button does exactly that). The fallback modal
//   on its .box (the modal is only the fallback: a UI that draws G.manip itself should call manipDone). Bots answer through choose() with ai:{kind:'manipulate',cards:[ids]} and return the same shape.
function manipAnswer(r,n){ // normalise any answer to {disc:[positions],keep:[positions top-first]}
  let o=r;if(typeof r==='string'){try{o=JSON.parse(r)}catch(e){o=null}}
  if(!o||typeof o!=='object')o={};
  const ok=i=>Number.isInteger(i)&&i>=0&&i<n;const disc=[...new Set((o.discard||[]).filter(ok))];
  const keep=[...new Set((o.keep||[]).filter(i=>ok(i)&&!disc.includes(i)))];
  for(let i=0;i<n;i++)if(!disc.includes(i)&&!keep.includes(i))keep.push(i);
  return {disc:disc.sort((a,b)=>a-b),keep}}
async function manipulate(p,n){
  n=Math.max(0,n|0);if(!n)return 0;
  ensureDeck(p,n);const m=Math.min(n,p.deck.length);
  if(!m){log(`${p.name} manipulates ${n}, but has no cards.`);return 0}
  const cs=[];for(let i=0;i<m;i++)cs.push(p.deck[p.deck.length-1-i]); // cs[0] = top
  const AIp=typeof isAI==='function'&&isAI(p);
  if(!G.sim&&!AIp)G.manip={p:p.idx,n:m,cards:cs.map((c,i)=>({i,uid:c.uid,id:c.id,name:def(c).name,img:C(c.id).img}))};
  let r;
  try{
    window.__chooseText='';
    r=await choose(`Manipulate ${m}: look at the top ${m===1?'card':m+' cards'} of your deck. Keep each on top or discard it, and put the kept ones in the order you want.`,[{label:'Done',value:'__manip',primary:true}],
      {html:manipHTML(cs),ai:{kind:'manipulate',cards:cs.map(c=>c.id)}});
    if(r==='__manip')r=window.__chooseText;
  }finally{G.manip=null;window.__mp=null}
  const a=manipAnswer(r,m);
  // take the m cards off the deck, put the kept ones back (keep[0] on top), discard the others top to bottom
  for(let i=0;i<m;i++)p.deck.pop();
  for(let k=a.keep.length-1;k>=0;k--){const c=cs[a.keep[k]];c.__knownTop=G.round;c.__knownTopBy=p.idx;p.deck.push(c)}
  for(const i of a.disc){const c=cs[i];delete c.__publicTop;delete c.__knownTop;delete c.__knownTopBy;discardCard(c);fxNote(c,'top','discard');if(def(c).onDiscard)await def(c).onDiscard(c)}
  log(`${p.name} manipulates ${n}${a.disc.length?` and discards ${a.disc.length}`:''}.`);
  return a.disc.length;
}
// Fallback modal for Manipulate: the cards side by side, a Keep/Discard toggle and left/right arrows under each kept card. Drawn into #manipBox.
function manipHTML(cs){
  if(typeof document==='undefined')return '';
  window.__mp={cs:cs.map(c=>({id:c.id,name:def(c).name})),ord:cs.map((_,i)=>i),disc:new Set()};
  return `<div id="manipBox" class="manipbox"></div><input type="text" data-ans="1" id="manipAns" style="display:none"><img alt="" width="1" height="1" style="position:absolute;opacity:0" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" onload="manipDraw()">`}
function manipDraw(){
  const S=window.__mp,box=document.getElementById('manipBox');if(!S||!box)return;
  const kept=S.ord.filter(i=>!S.disc.has(i)),gone=S.ord.filter(i=>S.disc.has(i));
  const cell=(i,pos)=>{const k=S.disc.has(i);const nm=['Top','2nd','3rd','4th','5th','6th'][pos]||(pos+1)+'th';
    return `<div class="mcell" style="display:inline-block;vertical-align:top;margin:4px;text-align:center;width:128px;${k?'opacity:.55':''}"><div style="font-size:11px;opacity:.8">${k?'Discard':nm}</div>
      <div style="width:120px;height:168px;margin:2px auto;background:url('${C(S.cs[i].id).img}') center/cover;border-radius:6px"></div>
      <div><button ${k?'disabled':''} onclick="manipMove(${i},-1)">&#9664;</button> <button onclick="manipToggle(${i})">${k?'Keep':'Discard'}</button> <button ${k?'disabled':''} onclick="manipMove(${i},1)">&#9654;</button></div></div>`};
  box.innerHTML=`<div style="font-size:12px;opacity:.8;margin-bottom:2px">On top of your deck, left to right:</div>${kept.map((i,k)=>cell(i,k)).join('')||'<i>(none)</i>'}${gone.length?'<div style="font-size:12px;opacity:.8;margin-top:6px">Going to your discard pile:</div>'+gone.map(i=>cell(i,0)).join(''):''}`;
  const a=document.getElementById('manipAns');if(a)a.value=JSON.stringify({keep:kept,discard:gone});
}
function manipToggle(i){const S=window.__mp;if(!S)return;if(S.disc.has(i))S.disc.delete(i);else S.disc.add(i);manipDraw()}
function manipMove(i,d){const S=window.__mp;if(!S)return;const kept=S.ord.filter(k=>!S.disc.has(k));const a=kept.indexOf(i),b=a+d;if(a<0||b<0||b>=kept.length)return;
  const j=kept[b],ia=S.ord.indexOf(i),ib=S.ord.indexOf(j);S.ord[ia]=j;S.ord[ib]=i;manipDraw()}
// For a UI that draws the decision itself: answer it (see the data shape above) and close the fallback modal.
function manipDone(answer){const m=document.getElementById('modal');const a=document.getElementById('manipAns');if(!m||!a)return false;a.value=JSON.stringify(answer||{});const b=m.querySelector('button.primary');if(b){b.click();return true}return false}
// Same pop-up as Manipulate (big card picture + buttons) for playing the top card of a deck: the player picks the District. AI / simulations use the normal District prompt.
async function chooseDistrictCard(c,t,f=()=>true,ai=null){
  const aiDec=typeof isAI==='function'&&typeof decider==='function'&&isAI(decider());
  if(G.sim||aiDec||!$('#game')||$('#game').hidden)return chooseDistrict(t,f,ai);
  const ok=G.districts.map((_,i)=>i).filter(f);
  if(!ok.length){log('No District is allowed here.');return null}
  if(typeof window!=='undefined'&&typeof window.__pixiRender==='function'){// Pixi table: no pop-up; the UI shows the card and highlights the legal Districts (ui/src/zoneplay.js)
    const src=window.CURSRC!=null?window.CURSRC:null;
    return new Promise(res=>{G.target={kind:'district',title:t,ok:new Set(ok),cancel:false,res,src,bare:src!=null,kw:src!=null?(window.CURKW||null):null,zp:{id:c.id,name:def(c).name,img:C(c.id).img}};hideZoom();render()});
  }
  return choose(t,ok.map(i=>({label:ok.length===1?`Play it in ${esc(G.districts[i].name)}`:`Play in ${esc(G.districts[i].name)}`,value:i,primary:ok.length===1})),{html:bigImg(c.id),ai:{kind:'human'}});
}
async function kill(p,filter=()=>true){
  const t=await chooseCard('Kill: choose a unit in play to put in its owner\'s discard pile.',c=>isUnit(c)&&c.faceUp&&filter(c),{ai:{kind:'target',harm:1,verb:'discard'},cancel:true});   // manual tool: can be closed
  if(!t||t===BACK)return null;
  log(`${p.name} kills ${cardLabel(t)}.`);await toDiscardByEffect(t,true);
  return t;
}
async function handoff(p,msg){
  if(homeSeat()!=null){render();return}
  G.viewer=null;G.seat=p.idx;render();
  if(G.opts.handoff)await choose(`Pass to ${esc(p.name)}`,[{label:`I'm ${esc(p.name)}: show my cards`,value:1,primary:true}],{html:`<p>${msg}</p>`,opaque:true,ai:{kind:'human'}});
  G.viewer=p.idx;render();
}
function step(mode,p,extra={}){return new Promise(res=>{G.ui={mode,p:p.idx,done:res,...extra};render()})}
// Leftover held votes must be stored back on the player's Entrenched cards in play (no dropping). 1 eligible card: all go there, no prompt; none: lost (logged); 2+: choose a card per vote.
async function placeLeftoverVotes(p){
  const elig=()=>G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx&&c.faceUp&&staysEntrenched(c));
  let mine=elig();const n0=G.fist[p.idx];if(n0<=0)return;
  if(!mine.length){log(`${p.name} has no Entrenched card to hold ${n0} leftover vote(s), so they are lost.`);G.fist[p.idx]=0;return}
  if(mine.length===1){const t=mine[0];G.fist[p.idx]=0;log(`${p.name}: ${n0} leftover vote(s) placed on ${def(t).name}.`);addVotes(t,n0);render();return}
  while(G.fist[p.idx]>0&&!G.over){mine=elig();if(!mine.length){log(`${p.name} has no Entrenched card left for ${G.fist[p.idx]} leftover vote(s), so they are lost.`);G.fist[p.idx]=0;break}
    G.actor=p.idx;const t=await choose(`${esc(p.name)}: put a leftover vote on which card? (${G.fist[p.idx]} left, you cannot drop them)`,mine.map(c=>({label:`${esc(def(c).name)} in ${G.districts[districtOf(c)].name}`,value:c})),{ai:{kind:'voteSpend'}});
    G.fist[p.idx]--;log(`${p.name} stores a vote on ${def(t).name}.`);addVotes(t,1);render()}
}
// Combined election panel: President commit + held votes (local elections, votes stored on cards) in one place. Reads the DOM, so it works the same for a guest.
function voteRead(){const u=G.ui,fist=u.fist||0;const amt=Math.max(0,Math.min(fist,parseInt(($('#amt')||{}).value)||0));const locs=[...document.querySelectorAll('.vloc:checked')].map(x=>+x.value);const se=$('#vstore');const store=se?Math.max(0,parseInt(se.value)||0):0;return {fist,amt,locs,store}}
function voteUpd(){if(!G||!G.ui||G.ui.mode!=='vote')return;const r=voteRead();let left=r.fist-r.amt-localTotal(r.locs.length)-r.store;const l=$('#vleft');if(l){l.textContent=left;l.style.color=left<0?'#e66':''}G.ui.amt=r.amt;G.ui.plan=r.locs;G.ui.store=r.store;
  document.querySelectorAll('.vloc').forEach(x=>{x.disabled=!x.checked&&left<localCost(r.locs.length);const lb=x.parentElement,c=lb&&lb.querySelector('.vcost');if(!c)return;const price=votesText(localCost(x.checked?r.locs.indexOf(+x.value):r.locs.length));c.textContent=price;lb.title=`Local election: ${price}, +1 VP and a policy`})}
function voteAdj(w,d){const e=$(w==='amt'?'#amt':'#vstore');if(!e)return;const r=voteRead();const left=r.fist-r.amt-localTotal(r.locs.length)-r.store;const v=(parseInt(e.value)||0)+d;if(v<0||(d>0&&left<1))return;e.value=v;voteUpd()}
function commitVotes(){if(!G||!G.ui||G.ui.mode!=='vote')return;const r=voteRead();let left=r.fist-r.amt;const locs=[];for(const i of r.locs){const c=localCost(locs.length);if(left>=c){locs.push(i);left-=c}}const store=Math.min(r.store,left);endStep({cand:G.ui.cand,amt:r.amt,locs,store})}
function endStep(v){if(G.busy)return;const d=G.ui.done;G.ui={mode:'idle'};d(v)}
async function busy(fn){G.busy=true;render();try{await fn();await flushPending()}finally{G.busy=false;render()}}

/* ============================================================
   GAME FLOW
   ============================================================ */
function newGame(names,handoffOn,cfg={}){
  UID=0;
  G={players:names.map((n,i)=>({idx:i,name:n,color:PCOLORS[i],avatar:(cfg.avatars&&cfg.avatars[i])||(typeof defaultAvatarFor==='function'?defaultAvatarFor(cfg.ai&&cfg.ai[i]&&cfg.ai[i].level,i):'obama'),deck:shuffle(STARTER.map(id=>mk(id,i))),hand:[],discard:[],classified:[],purged:[],pop:0,net:0,popStart:0,upop:0,upHit:false,downHit:false,money:0,vp:0,bank:0})),
     districts:DISTRICT_NAMES.map((n,i)=>({idx:i,name:n,policy:null,cards:[],corps:[]})),
     policyDeck:shuffle(POLICIES.map(p=>({...p}))),policyDiscard:[],
     shopDeck:shuffle(cfg.pool==='auto'?SHOP_POOL.filter(k=>CARDS[k].status==='auto'):[...SHOP_POOL]),shop:[],shopDiscard:[],pending:[],popQ:[],
     president:rnd(names.length),round:0,vpWin:Math.max(1,+cfg.vp||VP_DEFAULT),sim:!!cfg.sim,pool:cfg.pool||'all',sandbox:!!cfg.sandbox,onOver:cfg.onOver||null,phase:'',log:[],ui:{mode:'idle'},target:null,viewer:null,seat:0,busy:false,opts:{handoff:handoffOn},over:false,
     oppPat:names.map(()=>({layD:[0,0,0],layTot:0,layAtk:0,clsLaid:0,clsRev:0,clsRevAtk:0,clsRevDisrupt:0,clsRevLate:0,voteFist:0,votePres:0,voteN:0}))};
  G.seat=G.president;
  {const one=rnd(G.districts.length);G.districts.forEach((d,i)=>d.policy=i===one?drawPolicy():{...NO_POLICY})}
  if(G.sandbox)G.shop=[...ALL_IDS];else refillShop();
  (cfg.ai||[]).forEach((a,i)=>{if(a)G.players[i].ai=a});
  if(cfg.campaign)campaignInit(G,cfg); // campaign.js: decks, policies, fixed shop, feature flags
  if(!G.sim){$('#setup').hidden=true;$('#game').hidden=false}
  log(`${G.players[G.president].name} is the first President${G.campaign?'':' (random)'}.`);
  G.players.forEach(p=>{if(p.ai)speak(p.idx,'start')});
  loop();
}
async function loop(){const g=G;while(!g.over&&G===g){g.round++;if(!g.sim&&g.round>1)g.players.forEach(p=>{if(p.ai&&g.players.some(o=>o!==p&&o.vp-p.vp>=3))speak(p.idx,'losing')});await playRound();if(g.campaign&&G===g)campaignTimeUp(g);if(g.sim&&g.round>=40&&!g.over){g.over=true;g.winner=null;if(g.onOver)g.onOver(null)}}}

// R8: simultaneous placement. Pass 1 flips EVERY face-down card (and applies its popularity); pass 2 fires the played/entering triggers (same order as before),
// so every unit played this phase is already face up and visible to effects like Viking.
function revealAll(){const P=G.players;const sum=P.map(()=>0);
  const flipped=[];G.districts.forEach((d,di)=>d.cards.forEach(c=>{if(!c.faceUp){c.faceUp=true;const op=oppPat(c.owner);if(op&&di>=0&&di<3){op.layD[di]=(op.layD[di]||0)+1;op.layTot++;if(isUnit(c)&&(typeof def(c).atk==='number'?def(c).atk:0)>0)op.layAtk++}sum[c.owner]+=def(c).pop||0;flipped.push([c,di])}}));
  P.forEach((p,i)=>addPop(p,sum[i]));   // cards revealed together: one total per player, one clamp (District order doesn't matter)
  for(const [c,di] of flipped)onPlayed(c,di)}
async function playRound(){
  const P=G.players;
  G.phase='Upkeep';log(`— Turn ${G.round}: ${G.players[G.president].name} —`);
  G.presPolicy=false;
  P.forEach(p=>{drawCards(p,5);p.hit10=false;p.net=0;p.upHit=false;p.downHit=false;p.popDirty=false;p.vpStart=p.vp;p.popStart=p.pop;p.upop=p.pop});
  for(let i=0;i<G.districts.length;i++)await runDistrictTrigger(i,'turnStart',P[0]); // policy / card rules: "at the start of turn"
  await flushPending();if(G.over)return;
  G.phase='Lay';sfxPlay('turn');
  for(const p of order(G.president)){
    await handoff(p,'Lay cards face down in districts, and up to 1 card in your Classified zone.');
    await step('lay',p,{classifiedPlayed:false,sel:null});
    if(p.classified.some(c=>c.fresh)){const op=oppPat(p.idx);if(op)op.clsLaid++}
    G.districts.forEach(d=>d.cards.forEach(c=>c.fresh=false));p.classified.forEach(c=>c.fresh=false);
  }
  G.viewer=null;
  G.phase='Reveal';
  revealAll();
  if(!popOff())P.forEach(p=>log(`${p.name}'s popularity: ${p.pop} (${fmtNet(p.net)} this turn).`));
  render();await flushPending();if(G.over)return;
  G.phase='Activate';
  G.districts.forEach(d=>d.corps.forEach(k=>k.used=false));
  for(const p of order(G.president)){
    await handoff(p,'Activate your cards, corporations and Classified cards.');
    await step('activate',p);
    await forcedActivations(p);if(G.over)return;
  }
  G.viewer=null;
  G.phase='Phase end';
  snapControl();
  render();
  await cardsPhaseEnd();if(G.over)return;   // a card's VP can win the game right here
  await policyPhaseEnd();if(G.over)return;
  await flushPending();if(G.over)return;
  await election();
  if(!G||G.over)return;
  G.phase='Clean up';render();
  await cleanUpPlay();
  await cleanUpHands();
  await flushPending();if(G.over)return;
  P.forEach(p=>[...p.classified,...p.hand,...p.deck,...p.discard,...p.purged].forEach(c=>c.silenced=false));
  G.noTgtUnits=false;P.forEach(p=>p.corpChoice=false);
  const allCards=[...G.districts.flatMap(d=>d.cards),...P.flatMap(p=>[...p.hand,...p.classified,...p.deck,...p.discard,...p.purged])];allCards.forEach(c=>{if(c.rev&&c.rev.until==='turn')c.rev=null});
  G.districts.forEach(d=>d.cards.forEach(c=>{c.silenced=false;c.extraFacTurn=[];if(c.cants)for(const k in c.cants)if(c.cants[k]==='turn')delete c.cants[k]}));
  G.phase='Buy';
  await buyPhase();
  if(!G.sandbox)refillShop();render();
}
// Clean up, the hands: run right after cleanUpPlay().
async function cleanUpHands(){
  const P=G.players;
  for(const p of P){const list=(p.skipDiscard||skipDiscardMod(p))&&p.hand.length?await chooseKeep(p):p.hand.slice();const n=list.length;p.money+=n;if(n)log(`${p.name} discards ${n} card(s) from hand${G.campaign&&!G.campaign.features.money?'':` for $${n}`}.`);if(p.hand.length>n)log(`${p.name} keeps ${p.hand.length-n} card(s) in hand.`);for(const c of list)await discardFromHand(c)}
  G.cleanDbl=null;
  P.forEach(p=>p.skipDiscard=false);
}
// Clean up, the cards in play: R9 order (leavers go to the discard before pay-to-stay costs).
async function cleanUpPlay(){
  returnControl(); // "until the end of the turn" control ends before Clean up takes cards out of play
  applyEntrenchGrants();
  G.cleanDbl=liveDoublers(); // (Coyote) counts for the whole Clean up, even after it has left play; cleared once the hand is discarded
  // (Post Birth Abortion) "may skip discarding" too: read now, while its source is still in play (a card that isn't Entrenched leaves below, before the hand discard)
  for(const p of G.players)if(skipDiscardMod(p))p.skipDiscard=true;
  // R9: decide who stays first, send the cards that are certain to leave to the discard BEFORE the Entrenched pay-to-stay costs (e.g. Book Worm's
  // "purge a card from your discard"), so a card that was in play this turn can be paid with. Cards with a cost (and Entrenched cards) are still in play here.
  const stay=new Set(G.districts.flatMap(d=>d.cards).filter(c=>staysEntrenched(c)));
  for(const d of G.districts)for(const c of [...d.cards])if(!stay.has(c)&&!(def(c).rule.entrenched==='cost'&&!c.silenced))discardCard(c);
  await entrenchCosts();
  await entrenchCheck();
  for(const d of G.districts)for(const c of [...d.cards]){if(!stay.has(c)&&!staysEntrenched(c))discardCard(c);else{c.activated=false;c.acts=0;c.usedAct=null;c.exclUsed=false;c.grantUsed=false;if(c.entX>0)c.entX--}}
  for(const c of allInPlay())if(def(c).rule.entrenched==='cost')c.keep=false; // paying keeps it for this Clean up only: it pays again at the next one
  G.xUsed={};
}
// R14: who controls each District at the END of the play phase decides who may buy the shop cards it holds (not the Election, not the end of Phase end).
function snapControl(){G.ctlTurn=G.districts.map((_,i)=>controller(i))}
function oppPat(i){if(!G)return null;if(!G.oppPat)G.oppPat=G.players.map(()=>({layD:[0,0,0],layTot:0,layAtk:0,clsLaid:0,clsRev:0,clsRevAtk:0,clsRevDisrupt:0,clsRevLate:0,voteFist:0,votePres:0,voteN:0}));return G.oppPat[i]||null}
function fmtNet(n){return (n>0?'+':'')+n}

async function entrenchCheck(){ /* Entrenched is decided automatically from each card's condition */ }

async function policyPhaseEnd(){
  for(const i of G.districts.keys()){
    // each District's policy rules: phaseEnd (always) and controllerPhaseEnd (run by whoever controls it)
    if(await runDistrictTrigger(i,'phaseEnd')){G.actor=null;if(G.over)return;await flushPending();render()}
  }
  G.actor=null;
}
// R12: once a player has been at -10 popularity at any moment of the turn they pick up no votes in this Election (even if they climbed back).
const votesLocked=p=>!!(p.hit10||p.pop<=-10);
async function election(){
  const P=G.players;G.phase='Election';render();
  for(let di=0;di<G.districts.length;di++)await runDistrictTrigger(di,'electionStart',P[G.president]);
  const ctl=G.districts.map((_,i)=>controller(i));if(ctl.some(x=>x!=null))sfxPlay('district');   // (local elections use the control at the Election; G.ctlTurn, used for buying, was fixed at the end of the play phase)
  const count=P.map(p=>ctl.filter(x=>x===p.idx).length);
  let over=null;
  for(const p of P){if(wouldOverthrow(p))over=p}
  G.overthrew=over?{p:over.idx,round:G.round}:null;
  const fist=G.fist=P.map(p=>{
    let v=0;
    G.districts.forEach(d=>{if(votesStay(d.idx))return;d.cards.forEach(c=>{if(c.owner===p.idx&&c.faceUp)v+=votesOn(c)})});
    if(votesLocked(p)){log(`${p.name} reached -10 popularity this turn and cannot pick up votes.`);v=0}
    v+=p.bank;p.bank=0;return v});
  // Every vote comes off every card once they are picked up (printed "Has X votes" are used up until the card leaves play).
  // (R12: a player who cannot pick up votes keeps the votes on their cards: Entrenched cards hold them, the others leave play at Clean up)
  G.districts.forEach(d=>{if(votesStay(d.idx))return;d.cards.forEach(c=>{if(votesLocked(G.players[c.owner]))return;c.votes=0;c.campVotes=0;c.vSpent=true})});
  const fist0=fist.slice();
  log(`Votes picked up: ${P.map(p=>`${p.name} ${fist[p.idx]}`).join(', ')}.`);
  let winner=null;let commits=[];
  if(over){winner=over;log(`${over.name} controls ${count[over.idx]} districts and OVERTHROWS the election!`);}
  else{
    commits=[];
    for(const p of order(G.president)){
      await handoff(p,`Secretly commit votes for President. You have ${fist[p.idx]} vote(s).`);
      const myLocs=ctl.map((c,i)=>c===p.idx?i:-1).filter(i=>i>=0);const amt0=Math.max(0,fist[p.idx]-localTotal(myLocs.length));
      const canStore=G.districts.flatMap(d=>d.cards).some(c=>c.owner===p.idx&&c.faceUp&&staysEntrenched(c));
      commits[p.idx]=await step('vote',p,{fist:fist[p.idx],cand:p.idx,amt:amt0,locs:myLocs,canStore,plan:myLocs.slice(0,localMax(fist[p.idx]-amt0,myLocs.length)),store:0});
    }
    G.viewer=null;
    const tally=P.map(()=>0);
    commits.forEach((c,i)=>{if(P.length===2)c.cand=i;if(c.amt>0){tally[c.cand]+=c.amt;fist[i]-=c.amt}});
    P.forEach((_,qi)=>{const f0=fist0[qi]||0;if(f0<=0)return;const op=oppPat(qi);if(!op)return;op.voteN++;op.voteFist+=f0;op.votePres+=Math.min(f0,tally[qi]||0)});
    log(`Votes for President: ${P.map(p=>`${p.name} ${tally[p.idx]}`).join(', ')}.`);
    const max=Math.max(...tally);
    let top=P.filter(p=>tally[p.idx]===max);// Colin: ties, even at 0 votes, go to total popularity
    if(top.length>1){const bp=Math.max(...top.map(p=>p.pop));top=top.filter(p=>p.pop===bp);if(top.length===1)log('Tie broken by popularity.')}
    if(top.length===1)winner=top[0];else log('Nobody wins the presidency. The current President stays for turn order.');
  }
  if(winner){G.president=winner.idx;fireEvent('becamePresident',{d:-1,owner:winner.idx,by:winner.idx});winner.vp+=2;log(`${winner.name} becomes President and gains 2 VP.`);if(typeof triggerAvatarElectionWin==='function')triggerAvatarElectionWin(winner,'pres');speak(winner.idx,'vp');render()}
  // All election VP is scored before any policy is drawn or leftover vote placed, so a player who reaches the VP target ends the game at once.
  // Held votes: each player spends them in any order on local elections (localCost(n) votes each, once per District they control) or puts them on their cards in play.
  const won=P.map(()=>[]); // the Districts each player won: their policies are offered after the VP check
  for(const p of order(G.president)){
    const held=new Set();const pl=commits[p.idx];
    if(pl&&pl.locs){// the human's combined plan: local elections first, then votes stored on cards, the rest are dropped
      G.actor=p.idx;
      for(const i of pl.locs){if(G.over)break;if(ctl[i]!==p.idx||held.has(i)||fist[p.idx]<localCost(held.size))continue;fist[p.idx]-=localCost(held.size);held.add(i);p.vp+=1;log(`${p.name} wins a local election in ${G.districts[i].name}: +1 VP.`);if(typeof triggerAvatarElectionWin==='function')triggerAvatarElectionWin(p,'local');speak(p.idx,'election');render();won[p.idx].push(i)}
      continue}
    while(fist[p.idx]>0&&!G.over&&!(over&&over.vp>=vpWin())){ // an overthrow leaves nobody else able to score: stop asking once it has won
      const mine=G.districts.flatMap(d=>d.cards).filter(c=>c.owner===p.idx&&c.faceUp&&staysEntrenched(c));
      const locs=G.districts.map((_,i)=>i).filter(i=>ctl[i]===p.idx&&!held.has(i)&&fist[p.idx]>=localCost(held.size));
      if(!locs.length)break;// nothing but cards left: every vote must be stored (no dropping), after the policies below
      const opts=locs.map(i=>({label:`Local election in ${G.districts[i].name} (${votesText(localCost(held.size))}: +1 VP, draw a policy)`,value:{loc:i},loc:i,primary:true}))
        .concat(mine.map(c=>({label:`Put 1 vote on ${esc(def(c).name)} in ${G.districts[districtOf(c)].name} (Entrenched)`,value:c})));
      G.actor=p.idx;const t=await choose(`${esc(p.name)}: you have ${fist[p.idx]} held vote(s). Spend them on local elections or put them on your Entrenched cards in play (you cannot drop them).`,opts,{ai:{kind:'voteSpend'}});
      if(!t)break;
      if(t.loc!=null){const i=t.loc;fist[p.idx]-=localCost(held.size);held.add(i);p.vp+=1;log(`${p.name} wins a local election in ${G.districts[i].name}: +1 VP.`);if(typeof triggerAvatarElectionWin==='function')triggerAvatarElectionWin(p,'local');speak(p.idx,'election');render();won[p.idx].push(i);continue}
      fist[p.idx]--;log(`${p.name} stores a vote on ${def(t).name}.`);addVotes(t,1);render();
    }
  }
  G.actor=null;await flushPending();
  const checkWin=async()=>{
    const top=P.filter(p=>p.vp>=vpWin());if(!top.length)return false;
    const best=[...top].sort((a,b)=>b.vp-a.vp||b.pop-a.pop)[0];
    G.actor=null;G.fist=null;render();await gameWon(best);return true};
  if(!G.over&&await checkWin())return;
  // Nobody has won: the President's policy, then each player's local policies and leftover votes.
  if(winner&&!G.over)await offerPolicy(winner,null);
  for(const p of order(G.president)){
    const planned=!!(commits[p.idx]&&commits[p.idx].locs);
    if(planned||won[p.idx].length)G.actor=p.idx;
    for(const i of won[p.idx]){if(G.over)break;await offerPolicy(p,i)}
    await placeLeftoverVotes(p);await flushPending();
    if(planned)fist[p.idx]=0;
  }
  if(!G.over&&await checkWin())return;
  G.actor=null;G.fist=null;render();
}
// The game is won (VP target reached): at the Election, or at once when a card's VP reaches it.
async function gameWon(best){
  const P=G.players;
  G.over=true;G.phase='Game over';G.winner=best.idx;if(G.onOver)G.onOver(best);if(!G.sim)sfxPlay(P[best.idx].ai?'lose':'win');if(!G.sim&&typeof triggerAvatarElectionWin==='function')triggerAvatarElectionWin(best,'game');if(!G.sim)P.forEach(q=>{if(q.ai)speak(q.idx,q.idx===best.idx?'win':'lose',true)});if(G.campaign){campaignFinish();if(!G.sim)render();return} /* no modal, no learning: cfg.onEnd takes over */ if(G.sim)return;if(typeof learnFromGame==='function')learnFromGame(best.idx);render();
  await choose(youv(`${esc(best.name)} wins RACE!`),[{label:'New game',value:1,primary:true}],{html:`<p>${P.map(p=>`${esc(p.name)}: ${p.vp} VP, ${p.pop} popularity`).join('<br>')}</p>`,ai:{kind:'human'}});
  toMain();
}
async function offerPolicy(p,district){
  if(G.campaign&&!G.campaign.features.policies)return; // the round's preset policies stay; winners draw none
  const pol=drawPolicy();
  const opts=district==null?G.districts.map((d,i)=>({label:`Enact in ${d.name}`,value:i})).concat([{label:'Discard it',value:-1}]):[{label:`Enact in ${G.districts[district].name}`,value:district,primary:true},{label:'Discard it',value:-1}];
  const html=`<p>New policy:</p>${policyHTML(pol)}`;
  // Humans: a small docked prompt (title + the new policy + Discard); the District is picked by clicking it on the board (pick.districts). Bots answer from opts as before.
  const v=await choose(`${esc(p.name)} draws a policy`,opts,{html,ai:{kind:'policy',policy:pol},pick:{districts:district==null?G.districts.map((_,i)=>i):[district],policy:pol}});
  if(v==null||v<0){G.policyDiscard.push(pol);log(`${p.name} discards the policy ${pol.name}.`);return}
  const D=G.districts[v];if(!D.policy.none)G.policyDiscard.push(D.policy);D.policy=pol;if(district==null)G.presPolicy=true; // (Foreign Advisory) only the President's own policy counts
  fillSlots();log(`${p.name} enacts "${policyText(pol)}" in ${D.name}.`);render();
}
async function buyPhase(){
  if(G.campaign&&!G.campaign.features.shop)return;
  const seq=order((G.president+1)%G.players.length);
  let passes=0,i=0;const doneBuy=new Set(); // human players who pressed Done buying: priority stays passed, no re-prompt after others buy
  toggleDrawer('shopDrawer',true);
  while(passes<seq.length){
    const p=seq[i%seq.length];i++;
    if(doneBuy.has(p.idx)||(G.campaign&&p.idx!==0)){passes++;continue} // campaign: the president never buys
    const slotOk=G.districts.some((d,di)=>slotRule(di).buy&&slotCtl(di)===p.idx&&(d.slot||[]).some(id=>C(id).cost<=p.money));
    if(!G.shop.some((id,i)=>shopCost(id,i)<=p.money)&&!slotOk){passes++;continue}
    G.viewer=p.idx;G.seat=p.idx;
    const pick=await step('buy',p);
    if(pick==null){passes++;if(!p.ai)doneBuy.add(p.idx);log(`${p.name} passes.`);continue}
    passes=0;
    if(typeof pick==='object'){const D=G.districts[pick.d];const id=D.slot[pick.i];const c=mk(id,p.idx);if(await payBuyCost(p,c)){D.slot.splice(pick.i,1);p.money-=C(id).cost;const z=placeBought(p,c);log(`${p.name} buys ${C(id).name} from ${D.name} for $${C(id).cost} (${z==='discard'?'into discard':'on top of deck'}).`);await afterBuy(p,c);fireEvent('bought',{card:c,by:p.idx})}else{if(p._nbR!==G.round){p._nbR=G.round;p._noBuy=[]}p._noBuy.push(id);passes++}}
    else if(!(await buyCard(p,pick))){const id=G.shop[pick];if(p._nbR!==G.round){p._nbR=G.round;p._noBuy=[]}p._noBuy.push(id);passes++}
    await flushPending();render();
  }
  G.viewer=null;toggleDrawer('shopDrawer',false);
}

/* ============================================================
   UI ACTIONS
   ============================================================ */
function curP(){return G.players[G.ui.p]}
function findCard(uid){if(G.limbo){const c=G.limbo.find(c=>c.uid===uid);if(c)return c}for(const d of G.districts){const c=d.cards.find(c=>c.uid===uid);if(c)return c}for(const p of G.players)for(const z of ['hand','classified','discard','purged','deck']){const c=p[z].find(c=>c.uid===uid);if(c)return c}return null}
function laySelect(uid){if(G.ui.mode!=='lay')return;G.ui.sel=G.ui.sel===uid?null:uid;render()}
function layTo(target){if(G&&G.ui&&G.ui.mode==='lay'&&!curP().ai)setTimeout(()=>hintDone('lay'),0);
  const p=curP();const c=p.hand.find(c=>c.uid===G.ui.sel);if(!c)return;
  if(target!=='classified'&&!canPlayHere(p,target)){log(`You can't play another card in ${G.districts[target].name} (policy).`);return}
  if(target==='classified'&&G.campaign&&!G.campaign.features.classified)return;
  if(target==='classified'&&hasCant(c,'classify')){log(`${def(c).name} can't be Classified.`);return}
  p.hand.splice(p.hand.indexOf(c),1);c.fresh=true;if(target!=='classified')c.played=G.round;
  c.__from='hand';delete c.__sil; // it comes from the hand (a card taken back and laid again would still say 'play', and "when played" would not fire)
  if(target==='classified'){if(G.ui.classifiedPlayed||p.classified.length>=2){p.hand.push(c);c.fresh=false;return}p.classified.push(c);G.ui.classifiedPlayed=true}else G.districts[target].cards.push(c);
  G.ui.sel=null;render();
}
function layUndo(uid){
  const p=curP();const c=findCard(uid);if(!c||!c.fresh||c.owner!==p.idx)return;
  if(p.classified.includes(c))G.ui.classifiedPlayed=false;
  removeCard(c);c.fresh=false;p.hand.push(c);render();
}
function cardClick(uid){
  const u=G.ui;const c=findCard(uid);if(!c)return;
  if(G.busy||G.target){if(c.faceUp||canSee(c,G.viewer))showCard(c.id);return}
  if(u.mode==='lay'&&c.owner===u.p){if(curP().hand.includes(c))laySelect(uid);else if(c.fresh)layUndo(uid);return}
  if(u.mode==='activate'&&!curP().ai){inspect(c);return}
  if(c.faceUp||c.owner===G.viewer)showCard(c.id);
}
// Double-click any visible card (in play, in hand, in a pile view) to open its card menu.
let LAST_DOWN={uid:null,t:0};document.addEventListener('pointerdown',e=>{const el=e.target.closest&&e.target.closest('[data-uid]');LAST_DOWN={uid:el?+el.dataset.uid:null,t:Date.now()};const sc=shopCardEl(e);if(sc)LAST_SHOP={id:sc.dataset.id,t:Date.now()}},true);
let LAST_SHOP=null;
function openCardMenu(uid){const c=findCard(uid);if(!c)return false;if(typeof hideZoom==='function')hideZoom();if(G.busy||G.target){if(c.faceUp||canSee(c,G.viewer))showCard(c.id);return true}if(c.faceUp||c.owner===G.viewer){$('#modal').hidden=true;$('#modal').innerHTML='';inspect(c)};return true}
const shopCardEl=e=>e.target.closest&&e.target.closest('#shopGrid .card[data-id],#shopSlots .card[data-id]');
document.addEventListener('dblclick',e=>{if(typeof G==='undefined'||!G||G.sim)return;{const sc=shopCardEl(e),id=sc?sc.dataset.id:(LAST_SHOP&&Date.now()-LAST_SHOP.t<700?LAST_SHOP.id:null);if(id){e.preventDefault();showCard(id);return}}const el=e.target.closest&&e.target.closest('[data-uid]');const uid=el?+el.dataset.uid:(Date.now()-LAST_DOWN.t<700?LAST_DOWN.uid:null);if(uid==null)return;if(openCardMenu(uid))e.preventDefault()});
// Right-click a card (Arena style) to open its card menu; during targeting, right-click still cancels.
document.addEventListener('contextmenu',e=>{if(typeof G!=='undefined'&&G&&!G.sim){const sc=shopCardEl(e);if(sc){e.preventDefault();showCard(sc.dataset.id);return}}if(e.defaultPrevented||typeof G==='undefined'||!G||G.sim)return;const el=e.target.closest&&e.target.closest('[data-uid]');if(!el)return;e.preventDefault();openCardMenu(+el.dataset.uid)});
// Read-only viewer: sits on top of any prompt or menu (it never touches #modal, so the prompt is not replaced or lost).
function showCard(id){openPview(esc(C(id).name),bigImg(id))}
function openPview(title,html,tgt){hideZoom();const v=$('#pview');v.dataset.tgt=tgt?'1':'';v.innerHTML=`<div class="box" role="dialog" aria-label="viewer"><h3>${title}</h3>${html}<div class="opts" style="margin-top:10px"><button class="primary" onclick="hidePview()" title="Esc">Close</button></div></div>`;v.hidden=false;v.onclick=e=>{if(e.target===v)hidePview()}}
function hidePview(){const v=$('#pview');if(v&&!v.hidden){v.hidden=true;v.innerHTML=''}}
const pviewOpen=()=>{const v=$('#pview');return !!v&&!v.hidden};

// ---------- Inspector: activate + manual tools ----------
function cardSheet(c){
  const d=def(c);const o=G.players[c.owner];const ip=inPlay(c);
  const atk=!isUnit(c)?'—':ip?`${atkOf(c)}${atkOf(c)!==baseAtk(c)?` <span class="muted">(printed ${d.atk})</span>`:''}`:d.atk;
  const rows=[
    ['Name',esc(d.name)],['Faction',factionsOf(c).join(', ')],['Unit',isUnit(c)?'Yes':'No'],
    ...(popOff()?[]:[['Popularity',(d.pop>0?'+':'')+d.pop]]),['Attack',atk],['Votes',ip?votesOn(c):(d.votes||0)],
    ['Controller',`<b style="color:${o.color}">${esc(o.name)}</b>${c.retTo!=null?` (until end of turn, then ${esc(G.players[c.retTo].name)})`:''}`],['Zone',zoneName(c)],...(c.prev?[['Last left play',`turn ${c.prev.round}, with ${c.prev.votes} vote(s) and ${c.prev.atk} Attack${c.prev.district>=0?' in '+esc(G.districts[c.prev.district].name):''}`]]:[]),
    ['Activated',c.activated?'Yes':'No'],['Entrenched X',c.entX>0?`${c.entX} more clean up${c.entX>1?'s':''}`:'No'],['Entrenched',staysEntrenched(c)?'Yes':'No'],
  ];
  if(c.silenced)rows.push(['Silenced','Yes, until end of turn']);
  return `<table class="sheet">${rows.map(([k,v])=>`<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;
}
// Activate controls belong to the human whose Activate step it is: never during an AI's turn, never for a remote seat's cards on the host's screen, never on cards that player does not control.
function viewerMayAct(p){if(!p||p.ai)return false;if(typeof NET!=='undefined'&&NET){if(NET.role==='guest'&&NET.seat!=null&&p.idx!==NET.seat)return false;if(NET.role==='host'&&typeof isRemote==='function'&&isRemote(p))return false}return true}
function actBase(c,loose){if(!G||(!loose&&(G.target||G.busy))||!G.ui||G.ui.mode!=='activate')return false;const p=curP();return !!p&&!p.ai&&c.owner===p.idx&&inPlay(c)&&c.faceUp&&!c.silenced}
function actList(c){return ((def(c).rule&&def(c).rule.abilities)||[]).filter(a=>a.on==='activate')}
const actShort=t=>t.replace(/^(You must activate this\. |If [^,]*, you must activate this\. )?Activate:\s*/i,'');
// Every Activate a card has right now, own and granted alike: {key, text, by, used}. Own abilities are used once each per turn (unless exclusive); a granted one is that card's only Activate that turn.
function actEntries(c,loose){const out=[];if(!actBase(c,loose))return out;const al=actList(c);const multi=al.length>1;
  const ownOK=actsLeftOn(c)&&c.grantRound!==G.round&&!c.grantUsed;
  if(def(c).act)al.forEach((a,i)=>out.push({key:i,text:abilityText(a),by:null,unaffordable:!canPay(G.players[c.owner],a.pay),used:!ownOK||!canPay(G.players[c.owner],a.pay)||!actOpen(c,a,G.players[c.owner])||(multi&&!!((c.usedAct&&c.usedAct[i])||c.exclUsed)&&!(extraLeft(c)>0))}));
  grantedActs(factionsOf(c),c).forEach(([s,a],gi)=>out.push({key:'g'+gi,text:'Activate: '+(a.do||[]).map(stepText).join(', then '),by:def(s).name,used:!!c.activated||c.grantRound===G.round}));
  return out}
function canQuickAct(c){return actEntries(c).some(e=>!e.used)}
function quickAct(uid,i){const c=findCard(uid);if(c&&canQuickAct(c)){hideZoom();if(typeof i==='string'&&i[0]==='g')busy(()=>applyTool(c,'grant:'+i.slice(1)));else{if(i!=null)c.__actPick=i;busy(()=>applyTool(c,'act'))}}}
function inspect(c){
  const p=curP();const d=def(c);const mine=c.owner===p.idx&&!p.ai;
  if(!c.faceUp&&!mine)return;
  const owner=G.players[c.owner];
  const where=zoneName(c);
  const can=mine&&inPlay(c)&&c.faceUp&&!c.silenced&&actsLeftOn(c)&&c.grantRound!==G.round;
  const ents=mine&&G.ui.mode==='activate'?actEntries(c,true):[];
  const zacts=mine&&G.ui.mode==='activate'&&canZoneAct(c,p)?zoneActs(c):[];
  const html=`<div class="insp"><div class="big" style="background-image:url('${d.img}')"></div><div class="tools">
    ${cardSheet(c)}
    <div class="muted" style="max-width:300px"><b style="color:${STATUS_COL[d.status]}">${STATUS_LBL[d.status]}.</b> ${fill(esc(d.auto||'No abilities.'))}${cardCategories(c.id).length?`<br><span title="What this card's abilities do, by primitive category">Categories: ${cardCategories(c.id).map(k=>esc(CATS[k])).join(', ')}</span>`:''}${d.status!=='auto'?' <i>Apply the by-hand parts with these buttons and the Tools button.</i>':''} ${G.pool==='auto'?'':`<button onclick="$('#modal').hidden=true;$('#modal').innerHTML='';openEditor(${esc(JSON.stringify(d.name))})">Edit rules</button>`}</div>
  </div></div>`;
  const o=[];
  const ownEnts=ents.filter(e=>e.by==null);
  ents.forEach(e=>o.push({label:esc(actShort(e.text)?'Activate: '+actShort(e.text):'Activate')+(e.by?` <small>(granted by ${esc(e.by)})</small>`:''),value:e.by?'grant:'+e.key.slice(1):(ownEnts.length>1?'act:'+e.key:'act'),primary:!e.used,disabled:e.used}));
  zacts.forEach((a,i)=>o.push({label:`Activate from ${esc(ZKEYS[zoneKey(c)].toLowerCase())}: ${esc((a.do||[]).map(stepText).join(', then '))}`,value:'zact:'+i,primary:true}));
  if(mine&&inPlay(c)&&c.faceUp&&!c.silenced&&!d.act&&!c.activated&&G.ui.mode==='activate')o.push({label:'Mark activated',value:'act',primary:true});
  const manual=G.pool!=='auto';// "Runs automatically" games: no hand edits of stats, control or zones
  if(manual&&inPlay(c)&&c.faceUp){
    if(isUnit(c))o.push({label:'+1 Attack',value:'a+'},{label:'−1 Attack',value:'a-'});
    o.push({label:'+1 vote',value:'v+'},{label:'−1 vote',value:'v-'},{label:c.keep?'Unmark Entrenched':'Mark Entrenched',value:'keep'});
  }
  if(manual&&!mine&&inPlay(c)&&c.faceUp)o.push({label:'Take control until end of turn',value:'ctlT'},{label:'Take control',value:'ctlL'});
  if(manual)o.push({label:'Move to…',value:'moveto'});
  o.push({label:'Close',value:null});
  choose(esc(d.name),o,{html,pos:'center'}).then(v=>{if(v)busy(()=>applyTool(c,v)).then(()=>{if(!['act','commit','moveto'].includes(v)&&!String(v).startsWith('act:')&&!String(v).startsWith('grant:')&&!String(v).startsWith('zact:')&&findCard(c.uid))inspect(c)})});
}
/* Classified controls: arm-and-act on the table (Pixi UI, the one human seat vs bots). Response window = G.resp {seat,src,ids:[uids of the Classified cards that may answer],armed:uid|null,res}.
   Click a Classified card = arm / un-arm (respArm). A click on a highlighted District, or dropping the card on one (respPlay), plays it there at once, no prompt.
   Space/Enter or the Pass button = pass priority (respPass); Esc un-arms; P turns auto-pass on and passes this window. Fallback with no table UI (bots, the old table, hot-seat, online seats): engine.js responseWindow asks with a modal and playClassified asks "which district?". */
function respUI(q){return typeof window!=='undefined'&&!!window.__pixiRender&&G&&!G.sim&&q&&!q.ai&&homeSeat()===q.idx&&!(typeof isRemote==='function'&&isRemote(q))}
function respMine(){return !!(G&&G.resp&&!G.netGuest)}
function respPrompt(q,src,cs){return new Promise(res=>{G.resp={seat:q.idx,src:String(src).replace(/<[^>]*>/g,''),ids:cs.map(c=>c.uid),armed:null,res};hideZoom();render()})}
function respArm(uid){const r=G&&G.resp;if(!r||G.netGuest||!r.ids.includes(uid))return false;r.armed=r.armed===uid?null:uid;render();return true}
function respPlay(d,uid){const r=G&&G.resp;if(!r||G.netGuest)return false;const id=uid!=null?uid:r.armed;if(id==null||!r.ids.includes(id))return false;const q=G.players[r.seat],c=findCard(id);if(!c||!q.classified.includes(c)||!canPlayHere(q,d))return false;G.resp=null;render();r.res({c,d});return true}
function respPass(){const r=G&&G.resp;if(!r||G.netGuest)return false;G.resp=null;render();r.res(null);return true}
async function playClassified(p,c,dPre){
  const d=dPre!=null?dPre:await chooseDistrict(`${esc(p.name)}: commit Classified ${esc(def(c).name)} to which district?`,i=>canPlayHere(p,i));if(d==null)return;
  const fx0=G.__fx;G.__fx=null; // playing a Classified card is not a card effect
  p.classified.splice(p.classified.indexOf(c),1);c.__from='classified';delete c.__sil;c.faceUp=true;c.fresh=false;c.played=G.round;c.revR=G.round;/* each card can be revealed from Classified once per turn (responseWindow) */G.districts[d].cards.push(c);
  {const op=oppPat(p.idx);if(op){op.clsRev++;if(isUnit(c)&&(typeof def(c).atk==='number'?def(c).atk:0)>0)op.clsRevAtk++;if(typeof disrupts==='function'&&disrupts(c))op.clsRevDisrupt++;if(G.phase==='Phase end'||(typeof clsLate==='function'&&clsLate()))op.clsRevLate++}}
  if(popCostWaived(d)&&def(c).pop<0)log(`No popularity cost: Classified cards are free in ${G.districts[d].name}.`);else addPop(p,def(c).pop);onPlayed(c,d);
  G.__fx=fx0;
  log(`${p.name} reveals Classified ${def(c).name} into ${G.districts[d].name}.`);fireEvent('classifiedPlayed',{card:c,by:p.idx});
  await flushPending();
  if(!(await activateNow(c,p,dPre!=null)))await responseWindow(def(c).name); // activating as it is revealed is an activation like any other ('activated' fires)
}
async function applyTool(c,v){
  const p=curP();const owner=G.players[c.owner];
  // Activating (any kind) is only for the player whose step it is, and only on cards they control right now.
  if(c.owner!==p.idx&&(v==='act'||(typeof v==='string'&&(v.startsWith('zact:')||v.startsWith('grant:'))))){log(`${p.name} can't activate ${def(c).name}: ${G.players[c.owner].name} controls it.`);return}
  if(typeof v==='string'&&v.startsWith('zact:')){const a=zoneActs(c)[+v.slice(5)];if(a&&canZoneAct(c,p)&&zoneActOK(c,a,p))await useZoneAct(c,a,p);return}
  if(typeof v==='string'&&v.startsWith('act:')){c.__actPick=+v.slice(4);v='act'}
  if(typeof v==='string'&&v.startsWith('grant:')){const g=grantedActs(factionsOf(c),c)[+v.slice(6)];if(g&&!c.activated&&!c.grantUsed)await useGranted(c,g[0],g[1],p);return}
  switch(v){
    case 'act':if(def(c).act&&!actPayable(c,p,c.__actPick)){log(`${p.name} can't use ${def(c).name}'s Activate right now.`);c.__actPick=null;break}if(!p.ai)hintDone('activate');{const u=p.ai?null:undoPoint(p,c);if(c.activated&&!ownLeftNow(c))useExtraAct(c);c.activated=true;c.acts=(c.acts||0)+1;log(`${p.name} activates ${def(c).name}.`);fireEvent('activated',{card:c,by:p.idx});if(def(c).act)await def(c).act({p,card:c,d:districtOf(c),undo:u})}break;
    case 'a+':c.atkMod++;log(`${cardLabel(c)}: +1 Attack.`);break;
    case 'a-':c.atkMod--;log(`${cardLabel(c)}: -1 Attack.`);break;
    case 'v+':c.votes++;log(`${cardLabel(c)}: +1 vote.`);break;
    case 'v-':if(removeVotes(c,1)){log(`${cardLabel(c)}: -1 vote.`)}break;
    case 'keep':c.keep=!c.keep;break;
    case 'mv':{const d=await chooseDistrict('Move to which district?',i=>i!==districtOf(c));removeCard(c);G.districts[d].cards.push(c);log(`${def(c).name} moves to ${G.districts[d].name}.`);movedInPlay(c);await flushPending();break}
    case 'dis':log(`${cardLabel(c)} is discarded.`);discardCard(c);if(def(c).onDiscard)await def(c).onDiscard(c);break;
    case 'pur':purge(c);break;
    case 'hand':log(`${cardLabel(c)} returns to hand.`);removeCard(c);resetCard(c);G.players[c.owner].hand.push(c);zoneMoved(c,'hand');break;
    case 'top':log(`${cardLabel(c)} goes on top of its controller's deck.`);removeCard(c);resetCard(c);G.players[c.owner].deck.push(c);zoneMoved(c,'top');break;
    case 'cls':if(clsBlocked(G.players[c.owner],c))break;removeCard(c);resetCard(c);G.players[c.owner].classified.push(c);zoneMoved(c,'classified');log(`${owner.name} classifies ${def(c).name}.`);break;
    case 'ctlT':case 'ctlL':takeControl(c,p,v==='ctlT'?'turn':'leaves');break;
    case 'moveto':await moveMenu(c);break;
    case 'hdis':log(`${p.name} discards ${def(c).name} from hand.`);await discardFromHand(c);break;
  }
}
async function playerTools(){
  const p=curP();
  for(;;){
    const v=await choose(`${esc(p.name)}: tools`,[
      {label:'+1 popularity',value:'p+'},{label:'−1 popularity',value:'p-'},
      {label:'+$1',value:'m+'},{label:'−$1',value:'m-'},
      {label:'+1 VP',value:'vp+'},{label:'−1 VP',value:'vp-'},
      {label:'Draw 1',value:'draw'},{label:'Manipulate 1',value:'man'},{label:'Kill a unit',value:'kill'},
      {label:'Add AI to hand',value:'aih'},{label:'AI on top of deck',value:'aid'},{label:'Play an AI into a district',value:'aip'},
      {label:'Create corporation',value:'corp'},
      {label:'Done',value:null,primary:true}],{html:`<p>Pop <b>${p.pop}</b> · $<b>${p.money}</b> · VP <b>${p.vp}</b></p><p class="muted">Use these to apply card abilities the game doesn't run itself.</p>`});
    if(!v)break;
    switch(v){
      case 'p+':addPop(p,1);break;case 'p-':addPop(p,-1);break;case 'm+':p.money++;break;case 'm-':p.money=Math.max(0,p.money-1);break;
      case 'b+':p.bank++;break;case 'b-':p.bank=Math.max(0,p.bank-1);break;case 'vp+':p.vp++;break;case 'vp-':p.vp--;break;
      case 'draw':drawCards(p,1);log(`${p.name} draws a card.`);break;
      case 'man':await manipulate(p,1);break;
      case 'kill':await kill(p);break;
      case 'aih':p.hand.push(mk(TOKEN_ID,p.idx));log(`${p.name} adds an AI to their hand.`);break;
      case 'aid':p.deck.push(mk(TOKEN_ID,p.idx));log(`${p.name} puts an AI on top of their deck.`);break;
      case 'aip':{const d=await chooseDistrict('Play the AI into which district?');const c=mk(TOKEN_ID,p.idx);c.faceUp=true;G.districts[d].cards.push(c);addPop(p,C(TOKEN_ID).pop);onPlayed(c,d);log(`${p.name} plays an AI into ${G.districts[d].name}.`);await flushPending();await activateNow(c,p);break}
      case 'corp':{const d=await chooseDistrict('Create a corporation in which district?',i=>corpCap(i)>0&&G.districts[i].corps.length<corpCap(i),{kind:'district',harm:0,auto:true});if(d!=null)createCorp(p,d);break}
    }
    if(['p+','p-','m+','m-','b+','b-','vp+','vp-'].includes(v))log(`${p.name} adjusts: ${v.replace('+',' +1').replace('-',' -1').replace(/^p /,'popularity ').replace(/^m /,'$ ').replace(/^b /,'loose votes ').replace(/^vp /,'VP ')}.`);
    await flushPending();render();
  }
}
// Corporations (Colin): no selling. Each has "Activate: gain 1 of its District's resource" (once per turn, in your Activate step).
// A corporation's Activate (either kind) is an activation of its District's type, so Q, Lizard and Israel see it: the event first, then the ability, as for a unit.
// It is not a card: abilities whose text says "card" (cardsOnly) ignore it.
function corpActivated(p,D,k){const f=D.policy&&!D.policy.none&&D.policy.f!=='None'?D.policy.f:null;fireEvent('activated',{corp:k,d:D.idx,owner:p.idx,by:p.idx,faction:f})}
async function corpActivate(p,D,k){if(k.used)return;if(k.owner!==p.idx){log(`${p.name} can't activate a corporation in ${D.name}: ${G.players[k.owner].name} controls it.`);return}k.used=true;log(`${p.name} activates a corporation in ${D.name}.`);corpActivated(p,D,k);await sellYield(p,D,1,true);await flushPending();render()}
async function sellYield(p,D,val,income){if(!income)fireEvent('corpSold',{d:D.idx,owner:p.idx,by:p.idx});
  let y=polYield(D.policy);
  // Union Worker: until end of turn the player chooses what resource their corporations give (the standard yields, or the District's own).
  if(p.corpChoice){const base=[{res:'money',n:1},{res:'pop',n:2},{res:'atk',n:1},{res:'votes',n:1}],opts=[];for(const o of [y,...base])if(o&&!opts.some(q=>q.res===o.res))opts.push(o);
    const k=await choose(`${esc(p.name)}: what does the corporation in ${esc(D.name)} give?`,opts.map((o,i)=>({label:`${o.res==='votes'?'':o.n+' '}${ic(o.res==='votes'?'vote':o.res)}`.replace(/^1 /,''),value:i})),{ai:{kind:'corpYield'}});y=opts[k==null?0:k]}
  if(!y){log(`${D.name} has no policy, so its corporations give nothing.`);return}const why=income?`${val} corporation${val>1?'s':''} in ${D.name}`:`sold a corporation in ${D.name}`;
  if(y.res==='money'){if(G.campaign&&!G.campaign.features.money)return;const n=val*y.n;p.money+=n;log(`${p.name} gains $${n} (${why}).`);if(n>0)fireEvent('gainMoney',{d:D.idx,owner:p.idx,by:p.idx,amount:n})}
  if(y.res==='pop'){addPop(p,y.n*val);log(`${p.name} gains ${y.n*val} popularity (${why}).`)}
  if(y.res==='atk')await placeAtk(p,val*y.n,why);
  if(y.res==='votes')await placeVotes(p,val*y.n,why,true);
}
// A corporation is the type of its District's current policy, so it has what cards grant that type. Using one is its Activate for the turn, like the resource.
async function corpGrant(p,D,k,g){if(!g||k.used||k.owner!==p.idx)return;const u=p.ai?null:undoPoint(p,null,()=>{k.used=false});k.used=true;log(`${p.name} uses ${def(g[0]).name}'s granted Activate on a corporation in ${D.name}.`);corpActivated(p,D,k);await runAbility(g[0],{on:'activate',do:g[1].do},p,G.districts.indexOf(D),{undo:u});await flushPending();render()}
// Corporations: nothing granted, one click activates (no dialog). With a granted ability the click asks which one. No destroy option.
function corpReady(d,i){if(!G||G.busy||G.target||!G.ui||G.ui.mode!=='activate')return false;const p=curP();const k=G.districts[d]&&G.districts[d].corps[i];return !!(p&&!p.ai&&k&&k.owner===p.idx&&!k.used&&G.viewer===p.idx&&viewerMayAct(p))}
function corpClick(d,i){
  if(!G||!G.ui||G.ui.mode!=='activate'||G.busy||G.target)return;
  const p=curP();if(p.ai)return;const D=G.districts[d];const k=D&&D.corps[i];if(!k||k.owner!==p.idx||k.used)return;
  hideZoom();
  const gr=grantedActs([D.policy.f]);
  if(!gr.length){busy(()=>corpActivate(p,D,k));return}   // nothing granted: no menu, so no extra prompt before the resource prompt
  busy(async()=>{
    const v=await choose(`Corporation in ${D.name}`,[{label:`Activate: gain ${yieldText(D.policy)}`,value:'act',primary:true},...gr.map(([s,a],gi)=>({label:`${esc(def(s).name)} grants: ${esc((a.do||[]).map(stepText).join(', then '))}`,value:'grant:'+gi})),{label:'Close',value:null}]);
    if(typeof v==='string'&&v.startsWith('grant:'))await corpGrant(p,D,k,gr[+v.slice(6)]);
    if(v==='act')await corpActivate(p,D,k);
  });
}
function shopRefreshCard(p){return G.campaign?undefined:allInPlay().find(c=>c.owner===p.idx&&selfHook(c,'onBuy'))}
function canRefreshShop(p){return G.ui.mode==='buy'&&p&&p.shopRefreshRound!==G.round&&!!shopRefreshCard(p)}
function shopRefreshStart(){const p=curP();if(!canRefreshShop(p))return;G.ui.rsel=new Set();renderShop()}
function shopRefreshCancel(){delete G.ui.rsel;renderShop()}
function shopRefreshGo(){const p=curP();const sel=[...(G.ui.rsel||[])].sort((a,b)=>b-a);delete G.ui.rsel;if(!sel.length){renderShop();return}
  p.shopRefreshRound=G.round;const names=[];for(const i of sel){const old=G.shop[i];G.shopDiscard.push(old);const n=drawShop();if(n)G.shop[i]=n;else G.shop.splice(i,1);names.push(C(old).name)}
  log(`${p.name} uses ${def(shopRefreshCard(p)).name} to refresh ${sel.length} shop card(s): ${names.join(', ')}.`);render()}
function sandboxHand(i){if(!G.sandbox||G.ui.mode!=='buy'||G.busy)return;const p=curP();const c=mk(G.shop[i],p.idx);p.hand.push(c);c.__from='shop';zoneMoved(c,'hand');log(`${p.name} puts ${C(c.id).name} in hand (sandbox).`);render()}
function buyClick(i){
  if(G.ui.rsel){G.ui.rsel.has(i)?G.ui.rsel.delete(i):G.ui.rsel.add(i);renderShop();return}
  if(G.ui.mode==='buy'&&shopCost(G.shop[i],i)<=curP().money)endStep(i);
  else if(G.ui.mode==='activate'&&!G.busy&&!curP().ai&&!G.campaign)busy(()=>shopMenu(i));
  else showCard(G.shop[i]);
}
function zoneName(c){const o=G.players[c.owner];
  if(inPlay(c))return 'In play ('+G.districts[districtOf(c)].name+')';
  if(o.hand.includes(c))return 'Hand';if(o.classified.includes(c))return 'Classified';if(o.discard.includes(c))return 'Discard pile';
  if(o.purged.includes(c))return 'Purge pile';if(o.deck.includes(c))return o.deck[o.deck.length-1]===c?'Top of deck':'Deck';return ''}
const ZONES=[['hand','Hand'],['top','Top of deck'],['discard','Discard pile'],['play','In play (pick a district)'],['purge','Purge pile'],['classified','Classified'],['shop','Shop']];
async function moveMenu(c){
  const o=G.players[c.owner];const cur=zoneName(c);
  const z=await choose(`Move ${esc(def(c).name)} (now: ${cur}) to…`,ZONES.map(([k,l])=>({label:l,value:k,disabled:(k==='classified'&&o.classified.length>=2&&!o.classified.includes(c))})).concat([{label:'Cancel',value:null}]),{html:bigImg(c.id)+`<p class="muted">It goes to its controller's zones (${esc(o.name)}).</p>`});
  if(z)await moveTo(c,z);
}
async function moveTo(c,z){
  let o=G.players[c.owner];const from=zoneName(c);const nm=def(c).name;
  if(z==='play'){
    const d=await chooseDistrict(`Put ${esc(nm)} into play in which district?`);
    const was=inPlay(c);removeCard(c);if(!was)resetCard(c);c.faceUp=true;G.districts[d].cards.push(c);
    log(`${o.name}'s ${nm} moves from ${from} into play in ${G.districts[d].name}${was?'':' (it is played)'}.`);
    if(!was){addPop(o,def(c).pop);onPlayed(c,d);await flushPending();await activateNow(c,o)}else{movedInPlay(c);await flushPending()}
    return;
  }
  if(z==='purge'){log(`${o.name}'s ${nm} moves from ${from} to the purge pile.`);purge(c);return}
  removeCard(c);resetCard(c);o=G.players[c.owner];
  if(z==='hand')o.hand.push(c);
  if(z==='top')o.deck.push(c);
  if(z==='classified')o.classified.push(c);
  if(z==='discard'){o.discard.push(c);zoneMoved(c,'discard')}
  if(z==='shop'){if(G.campaign)campaignShopBack(c.id,c);else G.shop.push(c.id)}
  log(`${o.name}'s ${nm} moves from ${from} to ${ZONES.find(x=>x[0]===z)[1]}.`);
  if(z==='hand'||z==='top'||z==='classified')zoneMoved(c,z);
}
async function shopMenu(i){
  const p=curP();const id=G.shop[i];
  const z=await choose(`Move ${esc(C(id).name)} out of the shop to ${esc(p.name)}'s…`,ZONES.filter(x=>x[0]!=='shop').map(([k,l])=>({label:l,value:k,disabled:k==='classified'&&p.classified.length>=2})).concat([{label:'Shop discard (remove from shop)',value:'sdis'},{label:'Cancel',value:null}]),{html:bigImg(id)});
  if(!z)return;
  G.shop.splice(i,1);
  if(z==='sdis'){G.shopDiscard.push(id);log(`${C(id).name} is removed from the shop.`);return}
  const c=mk(id,p.idx);p.deck.push(c);log(`${p.name} takes ${C(id).name} from the shop.`);
  await moveTo(c,z);
}
function pileCardClick(uid){
  const c=findCard(uid);if(!c)return;
  if(G.ui.mode==='activate'&&!G.busy&&!curP().ai){$('#modal').hidden=true;$('#modal').innerHTML='';inspect(c)}
}

/* ============================================================
   RENDER
   ============================================================ */
// The player who may act right now on this screen (null during AI turns, remote seats, busy resolution, targeting).
function myTurnUI(){const u=G&&G.ui;if(!u||G.busy||G.target||!u.mode||u.mode==='idle')return null;const p=G.players[u.p];if(!p||p.ai||G.viewer!==p.idx||!viewerMayAct(p))return null;return p}
// Cards you can act on right now (outline only; no rule changes).
function actionable(c){
  const p=myTurnUI();if(!p||c.owner!==p.idx)return false;const m=G.ui.mode;
  if(m==='lay')return p.hand.includes(c)&&(G.districts.some((_,i)=>canPlayHere(p,i))||(!G.ui.classifiedPlayed&&p.classified.length<2&&!hasCant(c,'classify')));
  if(m==='activate'){
    if(inPlay(c))return canQuickAct(c);
    return (p.hand.includes(c)||p.classified.includes(c)||p.discard.includes(c)||p.purged.includes(c))&&canZoneAct(c,p)}
  return false}
function cardEl(c,size,{click=true,cls=''}={}){
  const owner=G.players[c.owner];const own=owner.color;
  const inHand=owner.hand.includes(c)||owner.classified.includes(c);
  const hidden=(inHand&&!canSee(c,G.viewer))||(inPlay(c)&&!c.faceUp&&!canSee(c,G.viewer));
  const T=tgtOkCard(c);
  if(hidden)return `<div class="card ${size} back ${T?'tgt':''}" style="border-color:${own}" ${T?`onclick="tgtCard(${c.uid})"`:''}><span class="own" style="background:${own}"></span></div>`;
  const d=def(c);const b=[];
  if(inPlay(c)&&c.faceUp&&isUnit(c))b.push(`<span class="bd ba" title="Attack">${atkOf(c)}</span>`);
  if(inPlay(c)&&votesOn(c))b.push(`<span class="bd bv" title="Votes">${ic('vote')}${votesOn(c)}</span>`);
  const st=[c.activated&&'used',staysEntrenched(c)&&(c.entX>0&&!c.silenced?`entrenched ${c.entX}`:'entrenched')].filter(Boolean);
  if(inPlay(c)&&c.faceUp&&c.entX>0&&!c.silenced)b.push(`<span class="bd be" title="Entrench counter: stays in play through ${c.entX} more clean up${c.entX>1?'s':''}">⏳${c.entX}</span>`);
  const sil=!!(inPlay(c)&&c.faceUp&&c.silenced);
  if(sil)b.push(`<span class="bd bs" title="Silenced: its text and Activate are off until end of turn">&#128263; SILENCED</span>`);
  if(st.length&&inPlay(c))b.push(`<span class="bd bt">${st.join(' · ')}</span>`);
  const oc=T?`onclick="tgtCard(${c.uid})"`:click?`onclick="cardClick(${c.uid})"`:'';
  if(!T&&viewerMayAct(curP())){const es=actEntries(c);if(es.some(e=>!e.used)){if(es.length>1)b.push(`<div class="hacts show">${es.map((e,n)=>`<button class="hact${e.used?' used':''}" ${e.used?'disabled':''} title="${esc(e.text)}${e.by?' (granted by '+esc(e.by)+')':''}" onclick="event.stopPropagation();quickAct(${c.uid},${typeof e.key==='string'?`'${e.key}'`:e.key})">${n+1}: ${esc(actShort(e.text))}${e.by?` <i class="gby">granted by ${esc(e.by)}</i>`:''}</button>`).join('')}</div>`);else b.push(`<button class="hact show" onclick="event.stopPropagation();quickAct(${c.uid},${typeof es[0].key==='string'?`'${es[0].key}'`:'null'})">Activate${es[0].by?` <i class="gby">granted by ${esc(es[0].by)}</i>`:''}</button>`)}}
  const rs=G&&G.stack&&G.stack.some(e=>e.src===c.uid);const rt=G&&G.stack&&G.stack.some(e=>e.tg.includes(c.uid));
  return `<div data-uid="${c.uid}" class="card ${size} ${click||T?'click':''} ${T?'tgt':''} ${!T&&actionable(c)?'can':''} ${rs?'resolving':''} ${rt?'targeted':''} ${!c.faceUp&&inPlay(c)?'fd':''} ${sil?'sil':''} ${cls}" data-img="${d.img}" style="background-image:url('${d.img}');border-color:${inPlay(c)?own:'#000'}" ${oc}>${inPlay(c)?`<span class="own" style="background:${own}"></span>`:''}${b.join('')}</div>`;
}
// One-time how-to pop-ups: shown until you first do the thing (saved in this browser).
const HINT_KEY='race-hints-v1';let HINTS_DONE={};try{HINTS_DONE=JSON.parse(localStorage.getItem(HINT_KEY)||'{}')}catch(e){}
function hint(k,text){const h=$('#hint');if(HINTS_DONE[k]||G.sim||!PREF.tips){h.hidden=true;return}h.innerHTML=`<span>${text}</span><button onclick="hintDone('${k}')">Got it</button>`;h.hidden=false;h.dataset.k=k}
function hintDone(k){HINTS_DONE[k]=1;try{localStorage.setItem(HINT_KEY,JSON.stringify(HINTS_DONE))}catch(e){}const h=$('#hint');if(h.dataset.k===k)h.hidden=true}
function hideHint(){const h=$('#hint');if(h)h.hidden=true}
// R19: no long prompt banners. A target choice shows one short word (the action), or, when it places votes/attack, only that icon on the cursor.
let TGTTOK=false;
function promptWord(t){const s=String(t.title||'').replace(/<[^>]*>/g,'').toLowerCase();
  const m=[[/purge/,'Purge'],[/\bkill|put .*discard|discard/,/kill/.test(s)||/unit/.test(s)?'Kill':'Discard'],[/swap/,'Swap'],[/control/,'Control'],[/silence/,'Silence'],[/play/,'Play'],[/move|another district/,'Move'],[/grow/,'Grow'],[/return|to (its|their|your) ((owner|controller)'s )?hand/,'Return'],[/entrench/,'Entrench'],[/classif/,'Classify'],[/vote/,'Vote'],[/attack/,'Attack']].find(([re])=>re.test(s));
  return m?m[1]:({district:'District',player:'Player',corp:'Corporation'}[t.kind]||'Target')}
function renderBanner(){
  const b=$('#tbanner');const t=G.target;drawTgtArrow();
  if(!t||!tgtMine()||!t.tok||G.sim){if(TGTTOK){popCurClear();TGTTOK=false}}
  else if(!POPCUR||!TGTTOK){popCursor(t.tok.k,t.tok.n);TGTTOK=true}
  if(!t){b.hidden=true;return}
  if(t.tok&&tgtMine()){b.hidden=true;return}
  b.classList.remove('compact');b.classList.remove('polpick');
  if(t.bare&&tgtMine()){
    if(t.kw&&t.src!=null){b.hidden=false;dockPos();b.classList.add('compact');b.innerHTML=`<b class="kw">${esc(t.kw)}</b>${tgtButtons(t)}`;return}
    b.hidden=true;return}
  b.hidden=false;dockPos();
  if(t.polPick&&tgtMine()){b.classList.add('compact','polpick');const one=t.ok.size===1?G.districts[[...t.ok][0]].name:null;b.innerHTML=`<div class="pph"><b>${one?`Click ${esc(one)} to enact this policy`:'Choose a District for this policy'}</b></div>${policyHTML(t.polPick)}<button class="pdisc" onclick="pickTarget(null)" title="Discard the policy (${t.ok.size+1})">Discard it</button>`;return}
  b.classList.remove('polpick');
  if(!tgtMine()){b.innerHTML=`<span>🎯 ${t.title} <span class="muted">Waiting for the player to choose…</span></span>`;return}
  if(!/commit Classified/i.test(String(t.title||''))){b.classList.add('compact');b.innerHTML=`<b class="kw">${esc(t.kw||promptWord(t))}</b>${tgtButtons(t)}`;return}   // the Classified commit prompt keeps its text until the Classified rework
  const how={card:'Click a highlighted card or pile (Discard, Purged, Classified, Deck).',district:'Click a highlighted District.',player:'Click a highlighted player.',corp:'Click a highlighted corporation.'}[t.kind]||'';
  b.innerHTML=`<span>🎯 ${t.title} <span class="muted">${how} <span class="kbd">Tab cycles, Enter picks</span></span></span>${t.list?`<button onclick="tgtList()" title="Pick from a list instead">List</button>`:''}${tgtButtons(t)}`;
}
/* Auto-pass Classified: per local human seat, session (single-player: also localStorage). Hotkey P. */
const AUTOPASS={};const AP_KEY='race.autopassCls';
function localSeat(){if(typeof NET!=='undefined'&&NET&&NET.role==='guest'&&NET.seat!=null)return NET.seat;const h=homeSeat();if(h!=null)return h;return G&&G.viewer!=null?G.viewer:null}
function clsAutoPass(q){if(!q||q.ai)return false;if(AUTOPASS[q.idx]===undefined){let v=false;if(homeSeat()===q.idx){try{v=localStorage.getItem(AP_KEY)==='1'}catch(e){}}AUTOPASS[q.idx]=v}return !!AUTOPASS[q.idx]}
function apToast(t){let e=document.getElementById('apToast');if(!e){e=document.createElement('div');e.id='apToast';e.setAttribute('role','status');e.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);background:#222;color:#fff;border:1px solid #888;border-radius:6px;padding:6px 14px;font:600 14px system-ui,sans-serif;z-index:99999;pointer-events:none;box-shadow:0 2px 10px #0008;transition:opacity .25s';document.body.append(e)}e.textContent=t;e.style.opacity='1';clearTimeout(e._t);e._t=setTimeout(()=>{e.style.opacity='0'},1600)}
function apPassOpen(){const m=document.getElementById('modal');if(!m||m.hidden)return;const h=m.querySelector('h3');if(!h||!/with a Classified card\?/.test(h.textContent))return;const b=[...m.querySelectorAll('.opts button')].find(x=>/^\s*Pass\s*$/.test(x.textContent)&&!x.disabled);if(b)b.click()}
function toggleAutoPass(seat){if(!G||G.sim)return;if(seat==null||typeof seat!=='number')seat=localSeat();const p=seat!=null?G.players[seat]:null;if(!p||p.ai)return;
  const on=!clsAutoPass(p);AUTOPASS[seat]=on;if(homeSeat()===seat){try{localStorage.setItem(AP_KEY,on?'1':'0')}catch(e){}}
  apToast('Auto-pass Classified: '+(on?'ON':'OFF'));render();if(on){apPassOpen();respPass()}}
function homeSeat(){if(!G||!G.players)return null;const h=G.players.filter(p=>!p.ai);return h.length===1?h[0].idx:null}
// Anything this player can still do in their Activate step (cards, granted abilities, policies, other-zone abilities, corporations).
function hasActsLeft(p){
  for(const c of allInPlay()){if(c.owner!==p.idx||c.silenced)continue;const dd=districtOf(c);
    if(def(c).act&&actsLeftOn(c)&&c.grantRound!==G.round&&!c.grantUsed&&actPayable(c,p))return true;
    if(!c.activated&&grantedActs(factionsOf(c),c).length)return true}
  if([...p.hand,...p.discard,...p.purged,...p.classified].some(c=>canZoneAct(c,p)))return true;
  return G.districts.some(D=>D.corps.some(k=>k.owner===p.idx&&!k.used));
}
function autoPassCheck(){if(!G||G.sim||G.over||G.busy||G.target||!G.ui||G.ui.mode!=='activate')return;const p=G.players[G.ui.p];if(!p||p.ai)return;if(!$('#modal').hidden)return;
  if(hasActsLeft(p))return;const ui=G.ui;clearTimeout(G.__ap);G.__ap=setTimeout(()=>{if(G&&G.ui===ui&&!G.busy&&!G.target&&$('#modal').hidden&&!hasActsLeft(p)){log(`${p.name} has nothing left to activate, so their Activate step ends.`);endStep()}},700)}
function render(){if(!G||G.sim)return;setTimeout(autoPassCheck,0);{const h=homeSeat();if(h!=null){G.seat=h;G.viewer=h}}if(!G.target&&pviewOpen()&&$('#pview').dataset.tgt)hidePview();renderBanner();renderMe();renderShop();renderLog()}
function skipDiscardMod(p){return allInPlay().some(c=>c.owner===p.idx&&selfHook(c,'skipDiscard'))}
async function chooseKeep(p){
  G.viewer=p.idx;G.seat=p.idx;render();
  const m=$('#modal');hideZoom();
  return new Promise(res=>{
    m.className=G.opts.handoff?'opaque':'';m.innerHTML=`<div class="box"><h3>${esc(p.name)}: skip discarding</h3><p class="muted">You may skip discarding this clean up. Tick the cards to discard${G.campaign&&!G.campaign.features.money?'':' ($1 each)'}. The rest stay in your hand for next turn.</p>${p.hand.map(c=>`<label class="ck"><input type="checkbox" data-u="${c.uid}"> ${esc(def(c).name)}</label>`).join('')}<div class="opts"><button class="primary" id="keepOk">Done</button></div></div>`;m.hidden=false;
    $('#keepOk').onclick=()=>{const ids=[...m.querySelectorAll('input:checked')].map(i=>+i.dataset.u);m.hidden=true;m.innerHTML='';G.viewer=null;res(p.hand.filter(c=>ids.includes(c.uid)))};
  });
}
function seatStats(p){
  const onCards=G.districts.reduce((s,d)=>s+d.cards.filter(c=>c.owner===p.idx&&c.faceUp).reduce((a,c)=>a+votesOn(c),0),0);
  return `<span class="rb vp" title="Victory points (first to ${vpWin()} wins)"><small>VP</small>${p.vp}</span><span class="rb" title="Money">${ic('money')}${p.money}</span>${(()=>{const pk=(G.fist&&G.fist[p.idx])||0;return `<span class="rb" title="${pk?`${onCards} on cards in play + ${pk} picked up`:'Votes on cards in play'}">${ic('vote')}${onCards+pk}</span>`})()}${(p.skipDiscard||skipDiscardMod(p))?'<span class="pw" style="background:#9fd8ff" title="Chooses which cards to discard at the next clean up">Skips discard</span>':''}`;
}
function popGem(p){return `<span class="rb pop ${p.pop<0?'neg':''}" title="Popularity ${p.pop} (-10 to 10)">${ic('pop')}${p.pop}</span>`}
function resRow(p){return `<div class="res">${seatStats(p)}${popGem(p)}</div><div class="res">${popBar(p)}</div>`}

const POPLAST={};
// Hypothetical popularity preview (UI only): the local player's own bar shows where popularity would go if the cards laid face down
// this turn (they all reveal together) plus the hand card being hovered or dragged were played. Never touches game state.
function popPv(p){
  if(!G||G.sim||popOff()||!G.ui||G.ui.mode!=='lay'||G.busy||G.ui.p!==p.idx||p.ai)return null;
  if(typeof NET!=='undefined'&&NET&&NET.role&&G.seat!=null&&p.idx!==G.seat)return null;
  let add=0,n=0;
  for(const d of G.districts)for(const c of d.cards)if(!c.faceUp&&c.owner===p.idx){add+=def(c).pop||0;n++}
  const uid=DRAG!=null?DRAG:(HSRC&&HSRC.isConnected&&HBIG&&!HBIG.hidden?+HSRC.dataset.uid:null);
  const hc=uid!=null?p.hand.find(c=>c.uid===uid):null;
  if(hc){add+=def(hc).pop||0;n++}
  if(!n)return null;
  const cur=p.upop??p.pop,st=p.popStart??p.pop,pred=cur+add,net=pred-st;
  return {add,pred,disp:Math.max(-10,Math.min(10,pred)),vote:net>=3&&!p.upHit,atk:!(net>=3&&!p.upHit)&&net<=-3&&!p.downHit};
}
function popBar(p){
  const pos=v=>(Math.max(-10,Math.min(10,v))+10)*5;const st=p.popStart??p.pop;const up=st+3,dn=st-3;
  const pv=popPv(p);
  const th=(v,cls,hit,lbl,k,txt,lit)=>`<span class="th ${cls} ${hit?'hit':''} ${lit?'lit':''}" style="left:${pos(v)}%" title="${lbl}">${ic(k)}${txt}${hit?' ✓':''}</span>`;
  const cp=pos(p.pop),w=Math.abs(cp-50);const last=POPLAST[p.idx];const lw=last==null?w:last;
  const a=cp,b=pv?pos(pv.disp):cp,gl=Math.min(a,b),gw=Math.abs(a-b);
  const pvLbl=pv&&pv.add?`Preview: ${pv.add>0?'+':''}${pv.add} popularity would put you at ${pv.pred}`:'';
  return `<span class="pbar" data-pi="${p.idx}" title="Popularity ${p.pop} (-10 to 10). Started this turn at ${st}. Net +3 or more this turn (${up}+): +1 vote. Net -3 or less (${dn} or lower): +1 Attack. Checked after each batch of simultaneous changes (so one reveal gives at most one), each once per turn, even at the ends. At -10 you cannot pick up votes from cards."><span class="trk"><span class="fp" data-w="${p.pop>0?w:0}" style="width:${p.pop>0?lw:0}%"></span><span class="fn" data-w="${p.pop<0?w:0}" style="width:${p.pop<0?lw:0}%"></span><span class="zero"></span><span class="gh ${pv&&gw>0?'on':''} ${pv&&pv.disp<p.pop?'loss':''}" style="left:${gl}%;width:${gw}%" title="${pvLbl}"></span><span class="st" style="left:${pos(st)}%" title="Start of turn: ${st}"></span>${th(dn,'dn',p.downHit,'+1 Attack at '+dn+(p.downHit?' (claimed)':''),'atk','Atk',pv&&pv.atk)}${th(up,'up',p.upHit,'+1 vote at '+up+(p.upHit?' (claimed)':''),'vote','Vote',pv&&pv.vote)}<span class="mk" style="left:${cp}%">${p.pop}</span><span class="ghl ${pv&&pv.add?'on':''} ${pv&&pv.disp<p.pop?'loss':''}" style="left:${b}%" title="${pvLbl}">\u2192 ${pv?pv.disp:''}</span></span></span>`;
}
// Fill animation: bars render at their previous fill width, then grow/shrink to the new value (CSS transition).
function popPvRefresh(){
  if(!G||G.sim||typeof document==='undefined')return;
  document.querySelectorAll('.pbar[data-pi]').forEach(el=>{
    const p=G.players[+el.dataset.pi];if(!p)return;
    const t=document.createElement('div');t.innerHTML=popBar(p);const n=t.firstChild;
    for(const sel of ['.gh','.ghl','.th.up','.th.dn']){const o=el.querySelector(sel),w=n.querySelector(sel);if(!o||!w)continue;o.className=w.className;o.style.cssText=w.style.cssText;o.title=w.title;if(sel==='.ghl')o.textContent=w.textContent}
  });
}
const PILE_NAME={discard:'Discard',purged:'Purged',classified:'Classified',deck:'Deck'};
function pileBox(p,z,bare){
  const cs=p[z];const top=cs[cs.length-1];
  const face=(z==='classified'||z==='deck')?(cs.length?'back':''):'';
  const bg=top&&z!=='classified'&&z!=='deck'?`background-image:url('${def(top).img}')`:'';
  const T=tgtInPile(p,z).length>0;
  const seeTop=z==='deck'&&top&&canSee(top,G.viewer)&&(top.owner!==G.viewer||(top.rev&&top.rev.all)||seesHidden(G.viewer));
  const deckAttr=z!=='deck'?'':T?`style="${seeTop?`background-image:url('${def(top).img}');`:''}cursor:pointer" onclick="tgtPile(${p.idx},'deck')"`:p.idx===G.viewer?`style="${seeTop?`background-image:url('${def(top).img}');`:''}cursor:pointer" onclick="openPile(${p.idx},'deck')"`:seeTop?`style="background-image:url('${def(top).img}');cursor:pointer" onclick="showCard('${top.id}')"`:`style="cursor:pointer" onclick="openPile(${p.idx},'deck')"`;
  const box=z==='deck'?`<div data-pile="${p.idx}-${z}" class="pile ${seeTop?'':face} ${T?'tgt':''}" ${deckAttr} title="${esc(p.name)}'s ${PILE_NAME[z]}: ${cs.length} card(s)${seeTop?'. Top card (visible to you): '+esc(def(top).name):''}">${cs.length?`<span class="pc">${cs.length}</span>`:'<span class="muted">empty</span>'}</div>`:`<button data-pile="${p.idx}-${z}" class="pile ${face} ${T?'tgt':''}" style="${bg}" onclick="${T?`tgtPile(${p.idx},'${z}')`:`openPile(${p.idx},'${z}')`}" title="Open ${esc(p.name)}'s ${PILE_NAME[z]}">${cs.length?`<span class="pc">${cs.length}</span>`:'<span class="muted">empty</span>'}</button>`;
  return bare?box:`<span class="pw2"><small class="muted">${PILE_NAME[z]}</small>${box}</span>`;
}
function openPile(pi,z){
  const p=G.players[pi];const t=G.target&&G.target.kind==='card'&&tgtMine()?G.target:null;
  // Normal activate step with nothing open: the old menu (click a card to move it). In any other moment: the read-only viewer, so it works while a prompt or a target pick is open.
  const legacy=!t&&$('#modal').hidden&&!G.busy&&G.ui&&G.ui.mode==='activate'&&!(typeof NET!=='undefined'&&NET.role==='guest');
  const mine=pi===G.viewer;
  const gridCard=(c,faceUp,n)=>{const ok=t&&t.ok.has(c.uid);
    if(!faceUp)return `<div class="card h back ${ok?'tgt click':''}" ${ok?`onclick="tgtCard(${c.uid})"`:''} title="Face-down card ${n}"></div>`;
    return `<div class="card h ${ok?'tgt click':''}" data-uid="${c.uid}" data-img="${def(c).img}" style="background-image:url('${def(c).img}')" onclick="${ok?`tgtCard(${c.uid})`:legacy?`pileCardClick(${c.uid})`:`this.classList.toggle('big2')`}" title="${esc(def(c).name)}"></div>`};
  let cs,title,note='',faceUp=c=>true;
  if(z==='deck'){cs=[...p.deck];if(mine||(t&&cs.some(c=>canSee(c,G.viewer))))cs.sort((a,b)=>def(a).name.localeCompare(def(b).name));else if(!t)cs=cs.filter(c=>canSee(c,G.viewer)).reverse();
    title=`${esc(p.name)}'s deck (${p.deck.length})`;note=mine?'Remaining cards, sorted by name. This is not the draw order. When the deck runs out, the discard pile is shuffled into it.':cs.length&&!t?`${cs.length} of ${p.deck.length} card(s) you can see, top of the deck first.`:`${p.deck.length} face-down card(s). Cards are drawn from the top; bought cards go on top.`;faceUp=c=>canSee(c,G.viewer)||mine}
  else if(z==='classified'){cs=[...p.classified];title=`${esc(p.name)}'s Classified zone (${cs.length})`;faceUp=c=>canSee(c,G.viewer);note=cs.length?(cs.every(c=>!faceUp(c))?`Face-down. Only ${esc(p.name)} can look at them.`:''):'Empty.'}
  else{cs=[...p[z]].reverse();title=`${esc(p.name)}'s ${PILE_NAME[z]} (${cs.length})`;note=(z==='discard'?'Most recent first. ':'')+(legacy?'Click a card to move it to another zone.':'Click a card to enlarge it.')}
  if(t){const all=cs.length,v=cs.filter(c=>t.ok.has(c.uid));cs=v;note=`<b>${v.length}</b> valid target${v.length===1?'':'s'}${all>v.length?` of ${all}`:''}. Click one to choose it.`}
  const html=`<p class="muted">${note}</p>${cs.length?`<div class="pgrid">${cs.map((c,i)=>gridCard(c,faceUp(c),i+1)).join('')}</div>`:(t?'':'<p class="muted">Empty.</p>')}`;
  if(legacy){choose(title,[{label:'Close',value:1,primary:true}],{html});return}
  openPview(title,html,!!t);
}
function renderMe(){
  const p=G.players[G.seat];const u=G.ui;const active=u.mode!=='idle'&&u.p===p.idx;const show=G.viewer===p.idx;
  $('#me').style.borderColor=p.color;$('#me').dataset.pid=p.idx;
  {const PT=G.target&&G.target.kind==='player'&&G.target.okP.has(p.idx)&&tgtMine();const me=$('#me');me.classList.toggle('tgt',!!PT);me.onclick=PT?(e=>{if(!e.target.closest('button,.card,.pile'))tgtPlayer(p.idx)}):null;me.title=PT?`Click to choose ${p.name}`:''}
  const canClass=u.mode==='lay'&&active&&!u.classifiedPlayed&&p.classified.length<2&&!(G.campaign&&!G.campaign.features.classified);
  let msg='',btns='';
  if(!(active&&show&&(u.mode==='lay'||u.mode==='activate')))hideHint();
  if(!active||!show){msg=G.busy?'Resolving…':`<span class="muted">${G.phase}…</span>`}
  else if(u.mode==='lay'){msg='';hint('lay','Drag a hand card onto your side of a district (bottom half) to place it face down, or onto your Classified zone to classify it. You can also click the card, then click where it goes. Click a placed card to take it back.');
    btns=`${u.sel&&canClass?`<button onclick="layTo('classified')">Classify selected</button>`:''}<button class="primary" id="mainBtn" title="Space or Enter" onclick="endStep()">Done laying</button>`}
  else if(u.mode==='activate'){msg='';hint('activate','Hover a card in play and press Activate, or click any card (in play, hand, piles or shop) to adjust or move it. Click one of your corporations to Activate it for its District resource (right-click it for abilities granted by cards).');
    btns=`${G.pool==='auto'?'':`<button onclick="busy(playerTools)" ${G.busy?'disabled':''}>Tools (pop, $, votes, AI…)</button>`}<button class="primary" id="mainBtn" title="Space or Enter" onclick="doneActivating()" ${G.busy?'disabled':''}>Done activating</button>`}
  else if(u.mode==='vote'){const pm=G.players.length===2;const lc=u.locs||[];
    msg=`<div class="votepanel"><div class="vrow"><b>President</b>${pm?'<span>for yourself</span>':G.players.map(q=>`<label><input type="radio" name="cand" ${u.cand===q.idx?'checked':''} onchange="G.ui.cand=${q.idx}"> <span style="color:${q.color}">${esc(q.name)}</span></label>`).join(' ')}
      <span class="vnum"><button onclick="voteAdj('amt',-1)" aria-label="Fewer votes">&minus;</button><input id="amt" type="number" min="0" max="${u.fist}" value="${u.amt}" oninput="voteUpd()" aria-label="Votes to commit"><button onclick="voteAdj('amt',1)" aria-label="More votes">+</button></span>
      <button class="primary" id="mainBtn" title="Space or Enter" onclick="commitVotes()">Commit votes</button></div>
    <div class="vrow vheld"><span>You have <b>${u.fist}</b> vote(s). Left to hold: <b id="vleft">0</b></span>
      ${lc.map(i=>{const pl=u.plan||[],at=pl.indexOf(i),price=votesText(localCost(at<0?pl.length:at));return `<label title="Local election: ${price}, +1 VP and a policy"><input type="checkbox" class="vloc" value="${i}" ${at>=0?'checked':''} onchange="voteUpd()"> Local election in ${esc(G.districts[i].name)} (<span class="vcost">${price}</span>)</label>`}).join('')}
      ${u.canStore?`<span class="vnum" title="Put held votes on your Entrenched cards in play, 1 vote each"><span>Store on card:</span><button onclick="voteAdj('store',-1)" aria-label="Fewer stored">&minus;</button><input id="vstore" type="number" min="0" value="${u.store||0}" oninput="voteUpd()" aria-label="Votes to store on cards"><button onclick="voteAdj('store',1)" aria-label="More stored">+</button></span>`:''}</div></div>`;
    btns='';setTimeout(voteUpd,0)}
  else if(u.mode==='buy'){msg=`You have <b>$${p.money}</b>. Click a card in the shop to buy it (it goes on top of your deck), or press Done buying.`;btns=`<button onclick="toggleDrawer('shopDrawer',true)" title="Shop (S)">Open shop</button><button class="primary" id="mainBtn" title="Done buying (D, Space or Enter)" onclick="endStep(null)">Done buying</button>`}
  $('#me').innerHTML=`
    <div class="zone" style="display:flex;flex-direction:column;gap:8px"><div class="mypop">${resRow(p)}</div><div style="display:flex;gap:10px;align-items:flex-end">
      <div><h4>Purged (${p.purged.length})</h4>${pileBox(p,'purged',true)}</div>
      <div><h4>Discard (${p.discard.length})</h4>${pileBox(p,'discard',true)}</div>
      <div><h4>Deck (${p.deck.length})</h4>${pileBox(p,'deck',true)}</div>
      <div id="myCls" class="${canClass&&u.sel?'cdrop':''}" ${canClass&&u.sel?`onclick="layTo('classified')" title="Click to classify the selected card"`:''}><h4>Classified (${p.classified.length}/2)${!p.ai?(()=>{const on=clsAutoPass(p);return ` <button id="apChip" class="ap-chip ${on?'on':'off'}" aria-pressed="${on}" title="Auto-pass Classified responses (P)" onclick="event.stopPropagation();toggleAutoPass(${p.idx})">Auto-pass ${on?'ON':'OFF'} (P)</button>`})():''}</h4><div style="display:flex;gap:4px">${p.classified.map(c=>cardEl(c,'s')).join('')}${p.classified.length<2&&(canClass&&u.sel||!p.classified.length)?`<button class="pile" ${canClass&&u.sel?'':'disabled'}><span class="muted">${canClass&&u.sel?'Classify here':'empty'}</span></button>`:''}</div></div></div></div>
    <div class="zone"><h4>${botAvatar(p,32)}${esc(p.name)}'s hand (${p.hand.length}) ${G.president===p.idx?'<span class="pres">★ President</span>':''}</h4>
      <div id="hand">${p.hand.map(c=>cardEl(c,'h',{cls:u.sel===c.uid?'sel':''})).join('')||'<span class="muted">no cards in hand</span>'}</div></div>
    <div id="bar" class="${!active||!show||u.mode==='lay'||u.mode==='activate'?'compact':''}"><span class="msg">${msg}</span>${btns}</div>`;
  if(active&&show&&u.mode==='lay'&&!p.ai)document.querySelectorAll('#hand .card').forEach(e=>e.draggable=true);
}
function doneBuying(){if(G&&G.ui&&G.ui.mode==='buy')endStep(null)}
function renderShop(){
  const buying=G.ui.mode==='buy';const p=buying?curP():(G.viewer!=null?G.players[G.viewer]:null);
  const mine=buying&&viewerMayAct(p)&&!p.ai;
  const sd=G.shopDeck.length;
  $('#shopInfo').textContent=`${G.shop.length} for sale`;
  const camp=G.campaign;
  $('#shopHead').innerHTML=`${p?`<span><b style="color:${p.color}">${esc(p.name)}</b> ${buying?'has':'have'} <span class="money" title="Money">$${p.money}</span></span>`:''}<span class="sp"></span><span class="muted" title="Cards left in the shop deck / shop discard">${camp?'':G.sandbox?'Sandbox: unlimited free copies':`${sd} left in deck${G.shopDiscard.length?` · ${G.shopDiscard.length} in discard`:''}`}</span>`;
  const db=$('#shopDone');if(db)db.hidden=!(buying&&mine);
  const bb=$('#shopRefreshBar');if(bb)bb.innerHTML=G.ui.rsel?`<b>Click shop cards to mark them for refresh (${G.ui.rsel.size} marked).</b><button class="primary" onclick="shopRefreshGo()">Refresh marked</button><button onclick="shopRefreshCancel()">Cancel</button>`:(buying&&canRefreshShop(p)?`<button class="primary" onclick="shopRefreshStart()">${esc(def(shopRefreshCard(p)).name)}: refresh shop cards</button>`:'');
  // District shop slots: cards held by a District; only its controller (at this turn's election) may buy them.
  const slots=[];G.districts.forEach((D,di)=>(D.slot||[]).forEach((id,si)=>slots.push({D,di,id,si})));
  const tag=(cost,can,need)=>`<span class="tagc ${can?'ok':'no'}" title="${can?'You can afford it':'Not enough money'}">$${cost}${can||!need?'':` · need $${need} more`}</span>`;
  $('#shopSlots').innerHTML=slots.length?`<h4>Held by Districts</h4><div class="row2">${slots.map(({D,di,id,si})=>{
    const may=mine&&slotRule(di).buy&&slotCtl(di)===p.idx;const ok=may&&C(id).cost<=p.money;const who=slotCtl(di);
    return `<div class="shopc ${mine&&!ok?'poor':''}"><div class="card s click" data-id="${id}" data-img="${C(id).img}" style="background-image:url('${C(id).img}');${ok?'border-color:var(--gold)':''}" onclick="slotClick(${di},${si})" title="${esc(C(id).name)}"></div><span><b>${esc(D.name)}</b></span>${tag(C(id).cost,!mine||ok,mine&&may?C(id).cost-p.money:0)}<span class="muted" style="font-size:11px">${!mine?'':may?(ok?'':'too expensive'):who==null?'no controller':'only '+esc(G.players[who].name)+' can buy'}</span>${ok?`<button class="primary" onclick="slotClick(${di},${si})">Buy</button>`:''}</div>`}).join('')}</div>`:'';
  let idx=G.shop.map((id,i)=>i);
  // Display order only (idx points into G.shop, so buying / refreshing by index is unaffected): faction, then cost, then name. Sandbox keeps the full-deck order.
  if(!G.sandbox&&!camp){const fk=i=>{const f=C(G.shop[i]).factions||[];const k=ALL_TYPES.findIndex(t=>f.includes(t));return k<0?99:k};
    idx.sort((a,b)=>fk(a)-fk(b)||C(G.shop[a]).cost-C(G.shop[b]).cost||C(G.shop[a]).name.localeCompare(C(G.shop[b]).name))}
  const cardHtml=i=>{const id=G.shop[i];const ok=mine&&!G.ui.rsel&&shopCost(id,i)<=p.money;const poor=mine&&!G.ui.rsel&&!ok;
    return `<div class="shopc ${G.ui.rsel&&G.ui.rsel.has(i)?'rsel':''} ${poor?'poor':''}"><div class="card h click" data-id="${id}" data-img="${C(id).img}" style="background-image:url('${C(id).img}');${ok?'border-color:var(--gold)':''}" onclick="buyClick(${i})" title="${poor?'Too expensive':ok?'Click to buy':esc(C(id).name)}"></div><span>${esc(C(id).name)}</span>${tag(shopCost(id,i),!mine||ok,poor?shopCost(id,i)-p.money:0)}${ok?`<button class="primary" onclick="buyClick(${i})">Buy</button>`:''}${G.sandbox&&mine?`<button onclick="sandboxHand(${i})" title="Sandbox: add a copy straight to your hand">Put in hand</button>`:''}</div>`};
  let left=0; // campaign: every slot keeps its place, sold ones say so
  $('#shopGrid').innerHTML=(camp?camp.slots.map(s=>s.sold?`<div class="shopc sold"><div class="card h" style="display:flex;align-items:center;justify-content:center;opacity:.45"><b>Sold</b></div><span>${esc(C(s.id).name)}</span></div>`:cardHtml(left++)):idx.map(cardHtml)).join('')||'<span class="muted">The shop is empty.</span>';
}
function toggleMenu(e){e.stopPropagation();const m=$('#gmenu');m.hidden=!m.hidden;$('#menuBtn').setAttribute('aria-expanded',String(!m.hidden))}
document.addEventListener('click',()=>{const m=$('#gmenu');if(m&&!m.hidden){m.hidden=true;$('#menuBtn').setAttribute('aria-expanded','false')}});
async function menuGo(k){
  $('#gmenu').hidden=true;
  if(k==='editor'){if(G&&G.pool==='auto')return;return openEditor()}
  if(k==='rules')return openGuide();
  if(k==='settings')return openSettings();
  if(k==='help')return openHelp();
  if(k==='main'){if(!G.over&&!(await confirmBox('Leave this game and go back to the main menu? The game will be lost.')))return;return toMain()}
  if(k==='concede'){
    if(G.campaign){ // only the player can concede; the result is a loss
      if(G.over||!(await confirmBox('Concede this election?')))return;
      G.over=true;G.phase='Game over';G.winner=1;G.target=null;$('#modal').hidden=true;$('#modal').innerHTML='';log(`${G.players[0].name} concedes. ${G.players[1].name} wins.`);if(G.onOver)G.onOver(G.players[1]);campaignFinish();render();return}
    const p=await choose('Who concedes?',G.players.map(p=>({label:esc(p.name),value:p})).concat([{label:'Cancel',value:null}]),{ai:{kind:'human'},html:'<p class="muted">The player who concedes loses. The leader among the others (most VP, then popularity) wins.</p>'});
    if(!p)return;const rest=G.players.filter(q=>q!==p);const best=[...rest].sort((a,b)=>b.vp-a.vp||b.pop-a.pop)[0];
    G.over=true;G.phase='Game over';log(`${p.name} concedes. ${best.name} wins.`);render();
    const v=await choose(youv(`${esc(p.name)} concedes. ${esc(best.name)} wins RACE!`),[{label:'Back to main menu',value:1,primary:true},{label:'Look at the table',value:0}],{ai:{kind:'human'},html:`<p>${G.players.map(q=>`${esc(q.name)}: ${q.vp} VP, ${q.pop} popularity`).join('<br>')}</p>`});
    if(v)toMain();
  }
}
function confirmBox(t){const m=$('#modal');const wasOpen=!m.hidden;const prev=m.innerHTML,pc=m.className;return choose(t,[{label:'Yes',value:true,primary:true},{label:'No',value:false}]).then(v=>{if(wasOpen&&!v){m.innerHTML=prev;m.className=pc;m.hidden=false}return v})}
function toMain(){hideHint();if(G)G.over=true;G=null;$('#modal').hidden=true;$('#modal').innerHTML='';$('#tbanner').hidden=true;['shopDrawer','logDrawer'].forEach(id=>$('#'+id).classList.remove('open'));$('#game').hidden=true;$('#setup').hidden=false}
function toggleDrawer(id,open){if(G&&G.sim)return;if(id==='shopDrawer'&&G&&G.campaign&&!G.campaign.features.shop)return; if(id==='logDrawer'&&!PREF.log)return;const d=$('#'+id);d.classList.toggle('open',open);if(id==='logDrawer'&&d.classList.contains('open')){renderLog();const b=$('#logBody');b.scrollTop=b.scrollHeight}}
const RULES_HTML=`<h2 class="rl-title">Rules</h2>
<p>These are the rules from the current playtest build. They still change.</p>
<div class="rl-stats"><div class="rl-stat"><span>Players</span><b>2-4</b></div><div class="rl-stat"><span>Play time</span><b>40-90 min</b></div><div class="rl-stat"><span>Win at</span><b>15 VP (default)</b></div></div>
<nav class="rl-nav"><span>On this page</span><a href="#rl-turn-structure" data-rl="rl-turn-structure">Turn structure</a><a href="#rl-popularity" data-rl="rl-popularity">Popularity</a><a href="#rl-entrenched" data-rl="rl-entrenched">Entrenched</a><a href="#rl-classified" data-rl="rl-classified">Classified</a><a href="#rl-attack-and-districts" data-rl="rl-attack-and-districts">Attack and districts</a><a href="#rl-corporations" data-rl="rl-corporations">Corporations</a><a href="#rl-other-rules" data-rl="rl-other-rules">Other rules</a><a href="#rl-keywords" data-rl="rl-keywords">Keywords</a></nav>
<section class="rl-sec" id="rl-turn-structure"><h3>Turn structure</h3>
<p>Win by reaching 15 victory points (VP) by default; the target can be changed at setup. Each turn has five parts, in this order.</p>
<div class="rl-step"><h4><span class="rl-num">1</span>Upkeep</h4>
<ul>
<li>Draw 5 cards.</li>
</ul>
</div>
<div class="rl-step"><h4><span class="rl-num">2</span>Play</h4>
<h5>Lay</h5>
<ul>
<li>Starting with the President, play any number of cards face down in districts and play up to 1 card classified in your Classified zone.</li>
<li>A Classified zone holds a maximum of 2 cards, which holds cards between turns.</li>
</ul>
<h5>Reveal</h5>
<ul>
<li>All non-Classified cards are revealed.</li>
<li>Pay popularity costs.</li>
</ul>
<h5>Activate</h5>
<ul>
<li>Starting with the President, use the Activate ability of your cards.</li>
<li>Phase end abilities and district control rewards trigger.</li>
</ul>
</div>
<div class="rl-step"><h4><span class="rl-num">3</span>Election</h4>
<h5>Check for an overthrow</h5>
<ul>
<li>A player who controls all 3 Districts overthrows the election.</li>
<li>The player who overthrew becomes President.</li>
</ul>
<h5>If there is no overthrow, cast votes for President</h5>
<ul>
<li>Players pick up all votes on cards and place the votes in their fists.</li>
<li>To choose who they vote for, players hold a colored cube matching that player alongside their vote cubes.</li>
<li>Votes without a colored cube can be spent on local elections, or stored on cards in play at the end of the election phase to use in future turns.</li>
<li>The most votes wins. Ties are broken by popularity. If still tied, nobody wins.</li>
<li>The winner becomes President.</li>
</ul>
<h5>The President</h5>
<ul>
<li>Gains 2 VP.</li>
<li>Draws 1 policy and may enact it at any district.</li>
<li>To enact a policy, put the current policy in the policy discard pile, then put the new policy in its place.</li>
</ul>
<h5>Local elections</h5>
<ul>
<li>Players may enact 1 local policy at each district they control by spending 1 vote.</li>
<li>Each local election scores 1 VP. Draw 1 policy and you may enact it in that district.</li>
<li>All election VP is scored before any policies are drawn. If someone reaches the VP target, the game ends right away.</li>
</ul>
</div>
<div class="rl-step"><h4><span class="rl-num">4</span>Clean up</h4>
<ul>
<li>Check Entrenched conditions.</li>
<li>Put all cards that are not Entrenched into the discard pile.</li>
<li>Discard your whole hand and gain $1 for each card discarded.</li>
<li>Cards discarded from your hand at Clean up count as discards ("when discarded" triggers fire). Cards leaving play at Clean up do not trigger "when discarded" abilities.</li>
</ul>
</div>
<div class="rl-step"><h4><span class="rl-num">5</span>Buy</h4>
<ul>
<li>The shop holds 2 cards for each player.</li>
<li>Starting with the player clockwise of the President, each player takes turns buying 1 card from the shop. This continues until all players pass on buying.</li>
<li>Bought cards go on top of your deck.</li>
<li>Put all unbought cards into the shop discard pile, then refresh the shop to 2 cards for each player.</li>
</ul>
</div>
</section>
<section class="rl-sec" id="rl-popularity"><h3>Popularity</h3>
<ul>
<li>Gain popularity equal to the blue circle when a card is revealed.</li>
<li>Gain a net +3 popularity in a turn to gain 1 vote.</li>
<li>Gain a net -3 popularity in a turn and a target unit gains 1 Attack.</li>
<li>If you drop to -10 popularity at any time, you cannot pick up votes.</li>
<li>Popularity unlocks are counted per turn, so each turn you can invest in popularity or in attack.</li>
</ul>
</section>
<section class="rl-sec" id="rl-entrenched"><h3>Entrenched</h3>
<ul>
<li>Entrenched cards stay in play as long as their condition is met.</li>
<li>They keep the attack and votes attached to them.</li>
</ul>
</section>
<section class="rl-sec" id="rl-classified"><h3>Classified</h3>
<ul>
<li>Each player has a Classified zone for 2 Classified cards.</li>
<li>You may reveal Classified cards after an Activation, a Classified card play, or phase end ability.</li>
<li>To play one, reveal it, commit it to a district, then activate it.</li>
<li>If a card moves zones before its ability resolves, its effect is canceled.</li>
<li>Targets are chosen before abilities resolve.</li>
</ul>
</section>
<section class="rl-sec" id="rl-attack-and-districts"><h3>Attack and districts</h3>
<ul>
<li>Each unit card has a red circle with an Attack number.</li>
<li>In a 3-4 player game place color block on cards to show who controls them.</li>
<li>You control a district when your cards there have more Attack than any other player's. If tied, nobody controls it.</li>
<li>Each district has 1 policy in play at a time.</li>
</ul>
</section>
<section class="rl-sec" id="rl-corporations"><h3>Corporations</h3>
<ul>
<li>Each district has 3 slots for corporations (some policies lower this). Corporations enter play from card effects.</li>
<li>Corporations have the card type of the policy in the district they are in.</li>
<li>Activate: gain 1 of the resource of the policy in this district. Each corporation can Activate once per turn, in its controller's Activate step.</li>
<li>Resources by policy type: Fascist gives Attack, Foreigner and Corporate give money, Progressive gives 2 popularity, Conspiracy gives 1 vote. Attack and votes go on cards in play.</li>
<li>Corporations are not sold and do not level up.</li>
</ul>
</section>
<section class="rl-sec" id="rl-other-rules"><h3>Other rules</h3>
<ul>
<li>If a rule references cards in your deck and your deck is empty, shuffle your discard pile and use it as your new deck.</li>
</ul>
</section>
<section class="rl-sec" id="rl-keywords"><h3>Keywords</h3>
<dl class="rl-kw">
<dt>Popularity</dt><dd>A resource added and subtracted by playing cards. It unlocks thresholds on the popularity track.</dd>
<dt>Manipulate X</dt><dd>Look at the top X cards of your deck. You may put any number of them in your discard pile.</dd>
<dt>Classify</dt><dd>The card becomes Classified.</dd>
<dt>Attack</dt><dd>A stat on unit cards.</dd>
<dt>Control a district</dt><dd>Have cards with more Attack in a district than other players. If tied, nobody controls it.</dd>
</dl>
</section>`;
function openGuide(){
  const m=$('#modal');m.className='center rulesm';m.hidden=false;
  m.innerHTML=`<div class="box"><div class="rl-head"><div class="opts"><button class="primary" id="hClose">Close</button></div></div><div class="rl" id="rlBody">${RULES_HTML}</div></div>`;
  const body=$('#rlBody');
  $('#hClose').onclick=()=>{m.hidden=true;m.innerHTML='';m.className=''};
  m.querySelectorAll('[data-rl]').forEach(a=>a.onclick=ev=>{ev.preventDefault();const t=document.getElementById(a.dataset.rl);if(t)t.scrollIntoView({behavior:'smooth',block:'start'})});
  body.scrollTop=0;
}

/* arrows from resolving cards to their targets */
let HBIG=null,HSRC=null,HMX=0,HMY=0;
function hideHandBig(){if(HBIG)HBIG.hidden=true;if(HSRC){HSRC.classList.remove('ph');HSRC=null}popPvRefresh()}
function showHandBig(c){
  if(HSRC===c&&HBIG&&!HBIG.hidden)return;
  if(HSRC&&HSRC!==c)HSRC.classList.remove('ph');
  if(!HBIG){HBIG=document.createElement('div');HBIG.id='handBig';document.body.appendChild(HBIG)}
  const r=c.getBoundingClientRect();HSRC=c;
  HBIG.className=c.className.replace(/\b(ph|collapsed)\b/g,'').trim();
  HBIG.style.cssText=c.style.cssText;HBIG.innerHTML=c.innerHTML;
  const w=r.width,sc=1.9,half=w*sc/2;let cx=r.left+w/2;cx=Math.max(half+4,Math.min(innerWidth-half-4,cx));
  HBIG.style.width=w+'px';HBIG.style.height=r.height+'px';
  HBIG.style.left=(cx-w/2)+'px';HBIG.style.top=(r.bottom-r.height-6)+'px';
  HBIG.hidden=false;c.classList.add('ph');popPvRefresh();
}
document.addEventListener('mouseover',e=>{
  HMX=e.clientX;HMY=e.clientY;if(DRAG!=null)return;
  const c=e.target.closest&&e.target.closest('#hand .card');
  if(c&&!c.classList.contains('collapsed'))showHandBig(c);else if(!e.target.closest||!e.target.closest('#handBig'))hideHandBig()});
document.addEventListener('mousemove',e=>{HMX=e.clientX;HMY=e.clientY});
document.addEventListener('mouseleave',hideHandBig);
function handHoverSync(){if(DRAG!=null)return;if(HSRC&&!document.contains(HSRC)){HSRC=null;if(HBIG)HBIG.hidden=true}
  if(!HBIG||HBIG.hidden){const el=document.elementFromPoint(HMX,HMY);const c=el&&el.closest&&el.closest('#hand .card');if(c&&HMX+HMY>0)showHandBig(c)}
  else if(HSRC)showHandBig(HSRC)}
let DRAG=null;
const BLANK_IMG=new Image();BLANK_IMG.src='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
let DGHOST=null;
function dragBigMove(x,y){if(!DGHOST)return;const w=DGHOST.offsetWidth,h=DGHOST.offsetHeight;DGHOST.style.left=(x-w/2)+'px';DGHOST.style.top=(y-h/2)+'px'}
function dragBigShow(c,x,y){
  if(!DGHOST){DGHOST=document.createElement('div');DGHOST.id='dragBig';document.body.appendChild(DGHOST)}
  const r=c.getBoundingClientRect();
  DGHOST.className=c.className.replace(/\b(ph|collapsed|dragging)\b/g,'').trim();
  DGHOST.style.cssText=c.style.cssText;DGHOST.innerHTML=c.innerHTML;
  DGHOST.style.width=r.width+'px';DGHOST.style.height=r.height+'px';
  DGHOST.hidden=false;dragBigMove(x,y);
}
function dragBigHide(){if(DGHOST)DGHOST.hidden=true}
function dropTarget(e){const cls=e.target.closest('#myCls');if(cls)return {t:'classified',el:cls};const d=e.target.closest('.district');if(!d)return null;const i=+d.dataset.di;const p=curP();if(!p||!canPlayHere(p,i))return null;return {t:i,el:d.querySelector('.half.mine')||d}}
document.addEventListener('dragstart',e=>{const c=e.target.closest&&e.target.closest('#hand .card');if(!c||!G||G.ui.mode!=='lay'){return}DRAG=+c.dataset.uid;hideZoom();popPvRefresh();e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setDragImage(BLANK_IMG,0,0)}catch(_){}dragBigShow(c,e.clientX,e.clientY);setTimeout(()=>{hideHandBig();c.classList.add('collapsed')},0);try{e.dataTransfer.setData('text/plain',String(DRAG))}catch(_){}});
document.addEventListener('dragover',e=>{if(DRAG==null)return;dragBigMove(e.clientX,e.clientY);const t=dropTarget(e);document.querySelectorAll('.dragover').forEach(x=>x.classList.remove('dragover'));if(t){e.preventDefault();e.dataTransfer.dropEffect='move';t.el.classList.add('dragover')}});
document.addEventListener('drop',e=>{dragBigHide();if(DRAG==null)return;const t=dropTarget(e);e.preventDefault();const uid=DRAG;DRAG=null;popPvRefresh();document.querySelectorAll('.dragover').forEach(x=>x.classList.remove('dragover'));if(t&&G.ui.mode==='lay'){G.ui.sel=uid;layTo(t.t)}});
document.addEventListener('dragend',()=>{dragBigHide();DRAG=null;popPvRefresh();document.querySelectorAll('#hand .card.collapsed').forEach(x=>x.classList.remove('collapsed'));document.querySelectorAll('.dragover').forEach(x=>x.classList.remove('dragover'))});

/* ---------- UI preferences (saved in this browser only) ---------- */
const PREF_KEY='race-ui-v1';
const PREF=Object.assign({hover:true,warn:true,log:true,chatter:true,sfx:true,tips:true,bgm:true,bgmTrack:'auto',vol:40,bgmVol:20},(()=>{try{return JSON.parse(localStorage.getItem(PREF_KEY)||'{}')}catch(e){return {}}})());
delete PREF.clsCtl;   // old saved Classified A/B setting: ignored (dropped on the next save)
/* Background music: synthesized loops (public domain / CC0), volume = the music slider, only after a user gesture (retried on later input if blocked), never during headless sims.
   PREF.bgmTrack = 'auto' rotates to the next track when one ends; a track file name loops that one. Only the playing track is fetched. */
const BGM_TRACKS=[
  {file:'audio/bgm/race-theme.wav',name:'Campaign Chill'},
  {file:'audio/bgm/boom-bap-capitol.wav',name:'Boom-Bap Capitol (rap beat)'},
  {file:'audio/bgm/trap-campaign.wav',name:'Trap Campaign (rap beat)'},
  {file:'audio/bgm/lofi-filibuster.wav',name:'Lo-Fi Filibuster (jazz-rap)'},
  {file:'audio/bgm/mozart-eine-kleine.wav',name:'Mozart: Eine kleine Nachtmusik'},
  {file:'audio/bgm/stars-and-stripes.wav',name:'Sousa: Stars & Stripes Forever'},
  {file:'audio/bgm/yankee-doodle-battle.wav',name:'American Heritage Medley'},
  {file:'audio/bgm/country-heartland.wav',name:'Country Heartland'},
  {file:'audio/bgm/pop-primaries.wav',name:'Pop Primaries'}];
let BGM=null,BGM_GESTURE=false,BGM_CUR=0,BGM_FAILS=0;
function bgmGain(){return Math.min(1,Math.max(0,(+PREF.bgmVol||0)/100))}
function bgmIdxOf(f){const i=BGM_TRACKS.findIndex(t=>t.file===f);return i<0?-1:i}
function bgmLoad(i){BGM_CUR=((i%BGM_TRACKS.length)+BGM_TRACKS.length)%BGM_TRACKS.length;
  if(!BGM){BGM=new Audio();BGM.volume=bgmGain();BGM.addEventListener('ended',()=>{if(PREF.bgmTrack==='auto'&&PREF.bgm&&!(G&&G.sim)){bgmLoad(BGM_CUR+1);BGM.play().catch(()=>{})}});
    BGM.addEventListener('playing',()=>{BGM_FAILS=0});
    BGM.addEventListener('error',()=>{if(PREF.bgmTrack==='auto'&&++BGM_FAILS<BGM_TRACKS.length){bgmLoad(BGM_CUR+1);bgmSync()}})}   // skip a broken track; give up once all have failed
  BGM.loop=PREF.bgmTrack!=='auto';BGM.src=BGM_TRACKS[BGM_CUR].file}
function bgmSync(){
  const want=PREF.bgm&&BGM_GESTURE&&!(typeof G!=='undefined'&&G&&G.sim);
  if(want){const sel=bgmIdxOf(PREF.bgmTrack);if(!BGM)bgmLoad(sel<0?0:sel);else if(sel>=0&&sel!==BGM_CUR)bgmLoad(sel);BGM.loop=PREF.bgmTrack!=='auto';if(BGM.paused)BGM.play().catch(()=>{})}
  else if(BGM&&!BGM.paused)BGM.pause()}
/* Any input (re)starts missing or paused music (also one that ended during a sim). Capture on window, so the UI's stopPropagation cannot hide it. */
function bgmWake(){BGM_GESTURE=true;if(PREF.bgm&&!(typeof G!=='undefined'&&G&&G.sim)&&(!BGM||BGM.paused))bgmSync()}
['pointerdown','pointerup','click','keydown','touchend'].forEach(ev=>window.addEventListener(ev,bgmWake,{capture:true,passive:true}));
function setPref(k,v){PREF[k]=v;try{localStorage.setItem(PREF_KEY,JSON.stringify(PREF))}catch(e){}if(k==='bgm'||k==='bgmTrack'){bgmSync();return}if(k==='bgmVol'){if(BGM)BGM.volume=bgmGain();return}if(k==='vol')return;if(k==='hover')hideZoom();if(k==='log'&&!v)$('#logDrawer').classList.remove('open');if(G&&!G.sim)render()}


/* ---------- sound effects (Web Audio, synthesized; never in headless sims) ---------- */
let AC=null;
function sfxCtx(){if(AC)return AC;try{const K=window.AudioContext||window.webkitAudioContext;if(K)AC=new K()}catch(e){}return AC}
['click','keydown','touchstart'].forEach(ev=>document.addEventListener(ev,()=>{const a=sfxCtx();if(a&&a.state==='suspended')a.resume().catch(()=>{})},{passive:true}));
function sfxTone(a,t,f,d,type,v,f2){const o=a.createOscillator(),g=a.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);
  g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.0002,v),t+0.01);g.gain.exponentialRampToValueAtTime(0.0001,t+d);o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+d+0.02)}
function sfxNoise(a,t,d,v,f0,f1){const n=Math.floor(a.sampleRate*d),b=a.createBuffer(1,n,a.sampleRate),x=b.getChannelData(0);for(let i=0;i<n;i++)x[i]=Math.random()*2-1;
  const s=a.createBufferSource();s.buffer=b;const fl=a.createBiquadFilter();fl.type='lowpass';fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(f1,t+d);
  const g=a.createGain();g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(0.0001,t+d);s.connect(fl);fl.connect(g);g.connect(a.destination);s.start(t)}
const SFX={
  play:(a,t,v)=>{sfxTone(a,t,440,.09,'triangle',v*.6,660);sfxTone(a,t+.07,660,.1,'triangle',v*.5)},
  act:(a,t,v)=>{sfxTone(a,t,520,.08,'sine',v*.5);sfxTone(a,t+.08,780,.12,'sine',v*.5)},
  buy:(a,t,v)=>{sfxTone(a,t,988,.07,'square',v*.25);sfxTone(a,t+.07,1319,.25,'square',v*.25)},
  kill:(a,t,v)=>{sfxTone(a,t,160,.25,'sine',v*1.2,45);sfxNoise(a,t,.25,v*.6,1800,150)},
  popUp:(a,t,v)=>{sfxTone(a,t,440,.08,'sine',v*.5);sfxTone(a,t+.07,660,.12,'sine',v*.5)},
  popDown:(a,t,v)=>{sfxTone(a,t,520,.08,'sine',v*.5);sfxTone(a,t+.07,330,.14,'sine',v*.5)},
  vote:(a,t,v)=>sfxTone(a,t,700,.06,'triangle',v*.6,900),
  district:(a,t,v)=>{[392,494,587].forEach((f,i)=>sfxTone(a,t+i*.08,f,.18,'triangle',v*.5))},
  vp:(a,t,v)=>{[523,659,784,1047].forEach((f,i)=>sfxTone(a,t+i*.1,f,i==3?.45:.14,'triangle',v*.55))},
  turn:(a,t,v)=>{sfxTone(a,t,880,.5,'sine',v*.5);sfxTone(a,t+.01,1320,.4,'sine',v*.2)},
  win:(a,t,v)=>{[523,659,784,659,784,1047].forEach((f,i)=>sfxTone(a,t+i*.13,f,i==5?.6:.16,'triangle',v*.6))},
  lose:(a,t,v)=>{[392,370,349,294].forEach((f,i)=>sfxTone(a,t+i*.18,f,i==3?.6:.2,'triangle',v*.5))}};
let SFX_CARD=null;
const CARD_SFX={};['Assassination Attempt','Dark Money','Drain the Swamp','Space Laser','Deep State','Voter Fraud','Molotov Cocktail','5G Tower','Cancel','To the Moon'].forEach(n=>CARD_SFX[n]=`audio/sfx/${slug(n)}.wav`);
const SFX_BUF={};/* url -> AudioBuffer | 'pending' | 'fail' */
function sfxLoad(url){const a=AC;if(!a||SFX_BUF[url])return;SFX_BUF[url]='pending';
  try{fetch(url).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(b=>new Promise((ok,no)=>a.decodeAudioData(b,ok,no))).then(buf=>{SFX_BUF[url]=buf}).catch(()=>{SFX_BUF[url]='fail'})}catch(e){SFX_BUF[url]='fail'}}
['click','keydown','touchstart'].forEach(ev=>document.addEventListener(ev,()=>{if(sfxCtx())Object.values(CARD_SFX).forEach(sfxLoad)},{passive:true,once:true}));
function sfxCard(c){if(typeof G!=='undefined'&&G&&G.sim)return false;if(!PREF.sfx)return false;const n=c&&typeof def==='function'&&def(c)&&def(c).name,url=n&&CARD_SFX[n];if(!url)return false;
  const a=AC,b=SFX_BUF[url];if(!a||a.state!=='running'){return false}if(!(b instanceof AudioBuffer)){sfxLoad(url);return false}
  try{const s=a.createBufferSource(),g=a.createGain();s.buffer=b;g.gain.value=Math.min(1,Math.max(0,PREF.vol/100));s.connect(g);g.connect(a.destination);s.start();return true}catch(e){return false}}
function sfxPlay(k){if(typeof G!=='undefined'&&G&&G.sim)return;if(!PREF.sfx||!SFX[k])return;const a=AC;if(!a||a.state!=='running')return;
  try{SFX[k](a,a.currentTime+.01,Math.min(1,Math.max(0,PREF.vol/100))*.5)}catch(e){}}
function sfxEvent(name){if(name==='played'||name==='classifiedPlayed'){if(!sfxCard(SFX_CARD))sfxPlay('play')}else if(name==='activated')sfxPlay('act');else if(name==='bought')sfxPlay('buy');
  else if(name==='killed'||name==='purged')sfxPlay('kill');else if(name==='becamePresident')sfxPlay('vp')}
function sfxLog(m){if(/ (places|stores) a vote| gains \d+ vote|: \+1 vote/.test(m))sfxPlay('vote');else if(/ gains \d+ VP|\+\d VP/.test(m))sfxPlay('vp');
  else if(/ gains \d+ popularity|takes \d+ popularity/.test(m))sfxPlay('popUp');else if(/ loses \d+ popularity/.test(m))sfxPlay('popDown')}

/* ---------- hover preview (cards) and tooltips (corporations, opponents) ---------- */
const Z=$('#zoom'),TIP=$('#tip');
let HOVEL=null,HOVT=0;
function hideTip(){TIP.style.display='none'}
function hideZoom(){clearTimeout(HOVT);HOVEL=null;Z.style.display='none';hideTip()}
function zoomStats(c){
  if(!c||!G||!G.districts||!inPlay(c))return '';
  try{const o=G.players[c.owner];const bits=[];
    if(!c.faceUp)bits.push('Face down');
    else{if(isUnit(c)){const a=atkOf(c),b=baseAtk(c);bits.push(`Attack <b>${a}</b>${a!==b?` <span class="muted">(printed ${def(c).atk})</span>`:''}`)}
      bits.push(`Votes <b>${votesOn(c)}</b>`)}
    const st=[c.activated&&'Used',c.silenced&&'Silenced',staysEntrenched(c)&&(c.entX>0&&!c.silenced?`Entrenched (${c.entX} more clean up${c.entX>1?'s':''})`:'Entrenched')].filter(Boolean);
    return `<div>${bits.join(' · ')}</div>${st.length?`<div>${st.join(' · ')}</div>`:''}<div class="muted">${esc(G.districts[districtOf(c)].name)} · <span style="color:${o.color}">${esc(o.name)}</span></div>`}
  catch(e){return ''}}
function placeBox(box,r,side){
  box.style.display='block';const w=box.offsetWidth,h=box.offsetHeight;
  let left=side?(r.left>innerWidth/2?r.left-w-12:r.right+12):r.left+r.width/2-w/2;
  left=Math.max(8,Math.min(innerWidth-w-8,left));
  let top=side?r.top-140:(r.bottom+8+h>innerHeight?r.top-h-8:r.bottom+8);
  top=Math.max(8,Math.min(innerHeight-h-8,top));
  box.style.left=left+'px';box.style.top=top+'px'}
function corpTip(d,i){const D=G.districts[d],k=D&&D.corps[i];if(!k)return '';const o=G.players[k.owner];const gr=grantedActs([D.policy.f]);
  return `<b style="color:${o.color}">${esc(o.name)}</b>'s corporation in ${esc(D.name)}<br>Activate: gain ${yieldText(D.policy)}<br>${k.used?'<b>Used this turn</b>':'<b style="color:var(--gold)">Ready</b>'}${corpReady(d,i)?'<br><span class="muted">Click to Activate it.</span>':''}${gr.length?`<br><span class="muted">Or use instead: ${esc(gr.map(([s])=>def(s).name).join(', '))}</span>`:''}`}
function oppTip(pi){const p=G.players[pi];
  return `<b style="color:${p.color}">${esc(p.name)}</b>${G.president===pi?' <span class="pres">★ President</span>':''}<br>Popularity <b>${p.pop}</b> · VP <b>${p.vp}</b> · $<b>${p.money}</b><br>Hand ${p.hand.length} · Deck ${p.deck.length} · Discard ${p.discard.length}<br>Purged ${p.purged.length} · Classified ${p.classified.length}`}
function showHover(t){
  const r=t.getBoundingClientRect();
  if(t.dataset.corp&&G&&G.districts){const [d,i]=t.dataset.corp.split(',').map(Number);TIP.innerHTML=corpTip(d,i);placeBox(TIP,r,false);return}
  if(t.classList.contains('seat')&&G&&G.players){TIP.innerHTML=oppTip(+t.dataset.pid);placeBox(TIP,r,false);return}
  if(!t.dataset.img)return;
  const c=t.dataset.uid&&G&&G.districts?findCard(+t.dataset.uid):null;const stats=zoomStats(c);
  Z.innerHTML=`<div class="zi" style="background-image:url('${t.dataset.img}')"></div>${stats?`<div class="zs">${stats}</div>`:''}`;
  Z.style.display='block';const zi=Z.querySelector('.zi');const sh=Z.offsetHeight-420;
  if(innerHeight-16<420+sh){zi.style.height=Math.max(120,innerHeight-16-sh)+'px';zi.style.backgroundSize='contain';zi.style.backgroundRepeat='no-repeat'}
  placeBox(Z,r,true)}
document.addEventListener('mouseover',e=>{
  const t=e.target.closest?e.target.closest('[data-img],[data-corp],.seat[data-pid]'):null;
  if(t===HOVEL)return;
  hideZoom();if(!t||!PREF.hover)return;
  if(t.closest('#hand'))return;   // own hand: card enlarges in place via CSS instead of a popup
  const m=$('#modal');if(!m.hidden&&!m.contains(t))return;   // a dialog is open: only preview cards inside it
  HOVEL=t;HOVT=setTimeout(()=>{if(HOVEL===t&&document.contains(t))showHover(t)},150)});
document.addEventListener('mouseout',e=>{if(!e.relatedTarget)hideZoom()});

/* ---------- game log: chronological, newest at the bottom, turn separators, card names preview on hover ---------- */
let _logKey='',_nameRe=null,_nameImg=null;
function logNames(){if(_nameRe)return;_nameImg={};const ns=[];Object.values(CARDS).forEach(d=>{if(d.name&&d.img&&d.name!=='AI'){const e=esc(d.name);if(!_nameImg[e]){_nameImg[e]=d.img;ns.push(e)}}});
  ns.sort((a,b)=>b.length-a.length);_nameRe=new RegExp('(?<![\\w])('+ns.map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\w])','g')}
function logLine(m){
  const t=/^— Turn (\d+)(?:: (.*))? —$/.exec(m);if(t)return `<div class="sep">Turn ${t[1]}${t[2]?' - '+esc(t[2]):''}</div>`;
  logNames();return `<div>${esc(m).replace(_nameRe,(x)=>`<span class="cn" data-img="${_nameImg[x]}">${x}</span>`)}</div>`}
function renderLog(){
  const b=$('#logBody');if(!b||!G||G.sim||!PREF.log)return;
  const key=G.log.length+'|'+G.log[0];if(key===_logKey&&b.childElementCount)return;_logKey=key;
  const atEnd=b.scrollTop+b.clientHeight>=b.scrollHeight-40;
  b.innerHTML=G.log.slice(0,300).reverse().map(logLine).join('');
  if(atEnd)b.scrollTop=b.scrollHeight}

/* ---------- unused activations: confirm when ending the Activate step ---------- */
function countActsLeft(p){let n=0;
  for(const c of allInPlay()){if(c.owner!==p.idx||c.silenced)continue;const dd=districtOf(c);
    if((def(c).act&&actsLeftOn(c)&&c.grantRound!==G.round&&!c.grantUsed&&actPayable(c,p))||(!c.activated&&grantedActs(factionsOf(c),c).length))n++}
  n+=[...p.hand,...p.discard,...p.purged,...p.classified].filter(c=>canZoneAct(c,p)).length;
  n+=G.districts.reduce((s,D)=>s+D.corps.filter(k=>k.owner===p.idx&&!k.used).length,0);return n}
async function doneActivating(){
  // mode check: a "Done activating" button not redrawn yet (auto-pass just ended the step) must not end the vote step with no votes
  if(!G||G.busy||!G.ui||G.ui.mode!=='activate')return;const p=curP();const ui=G.ui;
  const n=PREF.warn&&!(typeof NET!=='undefined'&&NET&&NET.role==='guest')?countActsLeft(p):0;
  if(n>0){window.__dw=false;
    const v=await choose(`You have ${n} unused activation${n>1?'s':''}. End step anyway?`,[{label:'End step',value:true,primary:true},{label:'Keep activating',value:false}],{html:`<label class="ck"><input type="checkbox" onchange="window.__dw=this.checked"> Don't warn me again</label>`});
    if(!v||G.ui!==ui)return;if(window.__dw)setPref('warn',false)}
  endStep()}

/* ---------- help and settings overlays ---------- */
let OVL='';
function openOvl(kind,html){hideZoom();OVL=kind;const o=$('#ovl');o.innerHTML=`<div class="box" role="dialog" aria-label="${kind}">${html}<div class="opts" style="margin-top:12px"><button class="primary" onclick="closeOvl()">Close</button></div></div>`;o.hidden=false}
function closeOvl(){OVL='';const o=$('#ovl');o.hidden=true;o.innerHTML='';if(document.activeElement&&document.activeElement.blur)document.activeElement.blur()}
$('#ovl').addEventListener('click',e=>{if(e.target.id==='ovl')closeOvl()});
function openHelp(){openOvl('help',`<h3>Keyboard shortcuts</h3><table>
  <tr><td><kbd>Space</kbd> / <kbd>Enter</kbd></td><td>Main button: Done laying, Done activating, Commit votes or Done buying</td></tr>
  <tr><td><kbd>D</kbd></td><td>Done buying (ends your Buy step)</td></tr>
  <tr><td><kbd>S</kbd></td><td>Show or hide the shop</td></tr>
  <tr><td><kbd>L</kbd></td><td>Show or hide the game log</td></tr>
  <tr><td><kbd>P</kbd></td><td>Toggle Auto-pass Classified: your Classified response windows are passed automatically (off by default)</td></tr>
  <tr><td><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd></td><td>While picking a target: move through the valid targets (cards, piles, Districts, players). <kbd>Enter</kbd> picks the marked one</td></tr>
  <tr><td><kbd>Esc</kbd></td><td>Close the card or pile viewer first, then a dialog, drawer or overlay; cancel or skip a target pick when allowed; deselect a hand card</td></tr>
  <tr><td><kbd>?</kbd></td><td>This help</td></tr></table>
  <h3 style="margin-top:12px">Mouse</h3><table>
  <tr><td>Hover</td><td>Large card preview (cards in play also show Attack, votes and status). Hover a corporation or an opponent for a summary.</td></tr>
  <tr><td>Click a pile</td><td>Discard, Purged, Classified and Deck open a viewer. It works while a prompt is open, and Close brings you back to the prompt.</td></tr>
  <tr><td>Picking a target</td><td>Click a glowing card, pile, District, player or corporation. A glowing pile opens and shows only the valid cards. The List button in the banner is the old menu.</td></tr>
  <tr><td>Click a corporation</td><td>Activate it. Right-click for abilities granted by cards.</td></tr>
  <tr><td>Gold outline</td><td>You can act on this card right now</td></tr></table>`)}
function openSettings(){openOvl('settings',`<h3>Settings</h3><p class="muted">Saved in this browser.</p>
  <label class="ck"><input type="checkbox" ${PREF.hover?'checked':''} onchange="setPref('hover',this.checked)"> Hover previews (cards, corporations, opponents)</label>
  <label class="ck"><input type="checkbox" ${PREF.warn?'checked':''} onchange="setPref('warn',this.checked)"> Warn about unused activations when ending the Activate step</label>
  <label class="ck"><input type="checkbox" ${PREF.log?'checked':''} onchange="setPref('log',this.checked)"> Show the game log</label>
  <label class="ck"><input type="checkbox" ${PREF.chatter?'checked':''} onchange="setPref('chatter',this.checked)"> Speech bubbles (bot chatter and avatar quips)</label>
  <label class="ck"><input type="checkbox" ${PREF.tips?'checked':''} onchange="setPref('tips',this.checked)"> Tooltips (how-to hints and bonus explanations)</label>
  <label class="ck"><input type="checkbox" ${PREF.sfx?'checked':''} onchange="setPref('sfx',this.checked)"> Sound effects</label>
  <label class="ck"><input type="checkbox" ${PREF.bgm?'checked':''} onchange="setPref('bgm',this.checked)"> Quiet background music (starts after your first click)</label>
  <label class="ck">Music track <select aria-label="Music track" onchange="setPref('bgmTrack',this.value)"><option value="auto" ${PREF.bgmTrack==='auto'?'selected':''}>Auto (rotate)</option>${BGM_TRACKS.map(t=>`<option value="${esc(t.file)}" ${PREF.bgmTrack===t.file?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>
  <label class="ck">Volume <input type="range" min="0" max="100" value="${PREF.vol}" aria-label="Sound effects volume" oninput="setPref('vol',+this.value)" onchange="sfxPlay('buy')"></label>`)}

/* ---------- card details window: a click outside it closes it (same as Close) ---------- */
const inspOpen=()=>{const m=$('#modal');return !!m&&!m.hidden&&!!m.querySelector('.insp .tools')&&!pviewOpen()};
let INSP_DOWN=false;
document.addEventListener('mousedown',e=>{INSP_DOWN=inspOpen()&&!e.target.closest('#modal .box')},true);
document.addEventListener('click',e=>{if(!INSP_DOWN)return;INSP_DOWN=false;if(!inspOpen()||e.target.closest('#modal .box'))return;
  const b=[...$('#modal').querySelectorAll('.opts button')].find(b=>/^close$/i.test(b.textContent.trim()));if(b){e.stopPropagation();e.preventDefault();b.click()}},true);
/* ---------- keyboard ---------- */
function escClose(){
  if(typeof pviewOpen==='function'&&pviewOpen()){hidePview();return}
  if(!$('#ovl').hidden){closeOvl();return}
  if(!$('#editor').hidden)return;
  if(respMine()&&G.resp.armed!=null){respArm(G.resp.armed);return}   // B: Esc un-arms the armed Classified card
  const m=$('#modal');
  if(!m.hidden){const bs=[...m.querySelectorAll('.opts button')],b=bs.find(b=>/^(close|cancel|keep activating)$/i.test(b.textContent.trim()))||bs.find(b=>/^(none|done picking)$/i.test(b.textContent.trim()));if(b)b.click();return}
  if(!G||G.sim||$('#game').hidden)return;
  if(G.target){if(G.target.kind==='yesno')pickTarget(false);else tgtDismiss();return}
  const open=['logDrawer','shopDrawer'].filter(id=>$('#'+id).classList.contains('open'));
  if(open.length){open.forEach(id=>toggleDrawer(id,false));return}
  if(G.ui&&G.ui.mode==='lay'&&G.ui.sel!=null)laySelect(G.ui.sel)}
// Target keyboard cycling: every glowing thing on the table, in screen order.
function tgtEls(){return [...document.querySelectorAll('#opps .tgt,#board .tgt,#me .tgt,#me.tgt')].filter(e=>e.offsetParent!==null||e.id==='me')}
function tgtKey(delta){const els=tgtEls();if(!els.length)return;let i=els.findIndex(e=>e.classList.contains('kf'));els.forEach(e=>e.classList.remove('kf'));i=i<0?(delta>0?0:els.length-1):(i+delta+els.length)%els.length;window.__kfIdx=i;els[i].classList.add('kf');els[i].scrollIntoView({block:'nearest',inline:'nearest'})}
function tgtEnter(){const e=document.querySelector('.kf');if(e&&e.isConnected){e.click();return true}return false}
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const tg=e.target;
  if(e.key==='Escape'){escClose();return}
  if(tg&&(/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)||tg.isContentEditable))return;
  if(!$('#editor').hidden)return;
  if(e.key==='?'){e.preventDefault();OVL==='help'?closeOvl():openHelp();return}
  if(!$('#ovl').hidden||!G||G.sim||$('#game').hidden)return;
  const k=e.key.toLowerCase();const modalOpen=!$('#modal').hidden;
  if(k==='l'&&PREF.log){toggleDrawer('logDrawer');return}
  if(k==='s'){toggleDrawer('shopDrawer');return}
  if(k==='p'&&!e.repeat){e.preventDefault();toggleAutoPass();return}
  if(respMine()&&(e.key===' '||e.key==='Enter')){e.preventDefault();if(!e.repeat)respPass();return}   // B: pass priority (never also the main button)
  if(k==='d'&&G.ui&&G.ui.mode==='buy'&&!G.busy&&!G.target&&!modalOpen&&tgtAllowed()){e.preventDefault();doneBuying();return}
  if(G.target&&tgtMine()){   // picking a target on the table
    if(G.target.polPick&&/^[1-9]$/.test(e.key)){const ds=[...G.target.ok],n=+e.key;if(n<=ds.length){e.preventDefault();pickTarget(ds[n-1])}else if(n===ds.length+1){e.preventDefault();pickTarget(null)}return}
    if(G.target.kind==='yesno'){const yk=e.key.toLowerCase();if(yk==='y'){e.preventDefault();pickTarget(true)}else if(yk==='n'||e.key==='Escape'){e.preventDefault();pickTarget(false)}return}
    if(e.key==='Tab'){e.preventDefault();tgtKey(e.shiftKey?-1:1);return}
    if(e.key==='Enter'&&tgtEnter()){e.preventDefault();return}
    return}
  if((e.key===' '||e.key==='Enter')&&!modalOpen){
    if(tg&&/^(BUTTON|A)$/.test(tg.tagName))return;   // the focused button handles it natively
    if(G.busy||G.target)return;
    const b=$('#mainBtn');if(b&&!b.disabled){e.preventDefault();b.click()}}
});

/* setup */
const BOT_AVATARS={hard:'icons/bot-trump.svg',easy:'icons/bot-biden.svg',medium:'icons/bot-bernie.svg',overthrow:'icons/bot-desantis.svg',rl:'icons/bot-obama.svg'};
// Bot chatter: BOT_LINES[level][eventKey] = [lines]. Add a level here to give another bot a voice.
const BOT_LINES={
  hard:{
    start:['Make America great again!','We\'re going to win so much.','Nobody knows more than me.'],
    election:['We\'re going to win so much.','Tremendous.','You\'re fired!'],
    vp:['Tremendous.','We\'re going to win so much.'],
    strong:['Tremendous.','Nobody knows more than me.'],
    lostCard:['Sad!','Fake news!','Rigged!'],
    buy:['Tremendous.','Nobody knows more than me.'],
    losing:['Sad!','Fake news!','Rigged!'],
    win:['We\'re going to win so much.','Tremendous.'],
    lose:['Sad!','Fake news!']},
  easy:{
    start:['Here\'s the deal.','Come on, man!','No joke.'],
    election:['Here\'s the deal.','No joke.'],
    vp:['No joke.','Here\'s the deal.'],
    strong:['No joke.','Here\'s the deal.'],
    lostCard:['Come on, man!','Malarkey!'],
    buy:['Here\'s the deal.','No joke.'],
    losing:['Come on, man!','Malarkey!'],
    win:['No joke.','Here\'s the deal.'],
    lose:['Come on, man!','Malarkey!']},
  medium:{
    start:['I am once again asking...','Not me. Us.','The billionaire class.'],
    election:['Not me. Us.','Not me. Us.'],
    vp:['Not me. Us.','Not me. Us.'],
    strong:['Not me. Us.','Not me. Us.'],
    lostCard:['The billionaire class.','I am once again asking...'],
    buy:['Not me. Us.','Not me. Us.'],
    losing:['The billionaire class.','I am once again asking...'],
    win:['Not me. Us.','Not me. Us.'],
    lose:['The billionaire class.','I am once again asking...']},
  overthrow:{
    start:['Free state of Florida.','Florida is where woke goes to die.'],
    election:['Free state of Florida.','Florida is where woke goes to die.'],
    vp:['Free state of Florida.','Florida is where woke goes to die.'],
    strong:['Free state of Florida.','Florida is where woke goes to die.'],
    lostCard:['Florida is where woke goes to die.','Free state of Florida.'],
    buy:['Free state of Florida.','Florida is where woke goes to die.'],
    losing:['Florida is where woke goes to die.','Free state of Florida.'],
    win:['Free state of Florida.','Florida is where woke goes to die.'],
    lose:['Free state of Florida.','Florida is where woke goes to die.']},
  rl:{
    start:['Yes we can.','Let me be clear.','Change we can believe in.'],
    election:['Yes we can.','Change we can believe in.'],
    vp:['Yes we can.','Let me be clear.'],
    strong:['Yes we can.','Let me be clear.'],
    lostCard:['Let me be clear.'],
    buy:['Let me be clear.'],
    losing:['Let me be clear.','Yes we can.'],
    win:['Yes we can.','Change we can believe in.'],
    lose:['Let me be clear.','Yes we can.']}};
const BOT_SAY={gap:8000,show:3000};
function sayLine(p,line,force){
  if(!G||G.sim||!PREF.chatter||!p||!line)return;
  const now=Date.now();if(!force&&p._sayT&&now-p._sayT<BOT_SAY.gap)return;
  if(!force){if(p._say&&now<p._sayUntil)return;if(p._sayRound!=null&&G.round-p._sayRound<2)return}p._sayRound=G.round;p._sayT=now;p._say=line;p._sayUntil=now+BOT_SAY.show;log(`${p.name}: "${line}"`);
  clearTimeout(p._sayTO);p._sayTO=setTimeout(()=>{if(p._say===line){p._say=null;placeBubbles()}},BOT_SAY.show);placeBubbles()}
function speak(pi,key,force){
  if(!G||G.sim||!PREF.chatter)return;const p=G.players&&G.players[pi];if(!p||!p.ai)return;
  const L=(BOT_LINES[p.ai.level]||{})[key];if(!L||!L.length)return;
  sayLine(p,L[Math.floor(Math.random()*L.length)],force)}
function botTalk(name,ev){
  if(!G||G.sim||!PREF.chatter||!ev)return;const by=ev.by,c=ev.card;
  if(name==='played'&&c&&ev.by!=null&&G.players[ev.by]&&c.owner===ev.by&&C(c.id).cost>=5)speak(ev.by,'strong');
  else if(name==='bought'&&by!=null)speak(by,'buy');
  if(name==='played'&&c&&by!=null&&G.players[by]&&!G.players[by].ai&&c.owner===by&&Math.random()<.08&&typeof AVATAR_QUIPS!=='undefined'){const q=AVATAR_QUIPS[G.players[by].avatar];const qk=by+':'+c.id;if(!G.quipShownCards)G.quipShownCards={};if(q&&!G.quipShownCards[qk]&&!(G.players[by]._say&&Date.now()<G.players[by]._sayUntil)&&!(G.players[by]._sayRound!=null&&G.round-G.players[by]._sayRound<2)){G.quipShownCards[qk]=1;sayLine(G.players[by],q[Math.floor(Math.random()*q.length)])}}
  else if((name==='killed'||name==='purged')&&c&&by!=null&&by!==c.owner)speak(c.owner,'lostCard');
  else if(name==='becamePresident'&&ev.owner!=null)speak(ev.owner,'election')}
function placeBubbles(){
  document.querySelectorAll('.avbubble').forEach(e=>e.remove());if(!G||G.sim||!PREF.chatter)return;
  for(const p of G.players){if(!p._say||Date.now()>p._sayUntil)continue;
    const anc=document.querySelector(`#opps .seat[data-pid="${p.idx}"] .bav`)||(G.ui&&G.ui.p===p.idx?document.querySelector('#me .zone h4 .bav'):null)||document.querySelector(`#opps .seat[data-pid="${p.idx}"]`);if(!anc)continue;
    const r=anc.getBoundingClientRect(),b=document.createElement('div');b.className='avbubble';b.textContent=p._say;b.style.borderColor=p.color;document.body.appendChild(b);
    const w=b.offsetWidth,h=b.offsetHeight;let cls='l',left=r.left-w-12,top=r.top-6;
    if(left<4){cls=r.top-h-12>4?'u':'d';left=Math.max(4,Math.min(r.left,innerWidth-w-4));top=cls==='u'?r.top-h-12:r.bottom+10}
    b.classList.add(cls);b.style.left=left+'px';b.style.top=Math.max(4,top)+'px'}}
function botAvatar(p,sz){if(p&&typeof renderAvatarSVG==='function'&&typeof avatarStateFor==='function')return `<span class="bav pxav">${renderAvatarSVG(p.avatar,avatarStateFor(p),sz||56)}</span>`;const u=p&&p.ai&&BOT_AVATARS[p.ai.level];return u?`<img class="bav" src="${u}" alt="" title="${esc(p.name)}">`:''}
const BOT_NAMES={easy:'BIDEN',medium:'BERNIE',hard:'TRUMP',overthrow:'DESANTIS',rl:'OBAMA'};
function syncAvatarPreview(i){const el=document.getElementById('avp'+i),sel=document.getElementById('av'+i);if(el&&sel&&typeof renderAvatarSVG==='function')el.innerHTML=renderAvatarSVG(sel.value,'idle',40)}
function syncSeatAvatarLock(i){const who=document.getElementById('who'+i)?.value,sel=document.getElementById('av'+i),el=document.getElementById('avp'+i);if(!sel)return;const isBot=!!(who&&who!=='online');
  if(isBot){if(typeof defaultAvatarFor==='function')sel.value=defaultAvatarFor(who,i);sel.disabled=true;if(el){el.title='Locked to this AI bot';el.style.cursor='default'}}
  else{sel.disabled=false;if(el){el.title='Click to change avatar';el.style.cursor='pointer'}}
  syncAvatarPreview(i)}
function cycleAvatar(i){const sel=document.getElementById('av'+i);if(!sel||sel.disabled)return;sel.selectedIndex=(sel.selectedIndex+1)%sel.options.length;sel.dataset.manual='1';syncAvatarPreview(i)}
function drawNames(){const n=+$('#np').value;const avOpts=typeof AVATAR_LIST!=='undefined'?AVATAR_LIST:[{id:'obama',name:'Commander'}];$('#names').innerHTML=Array.from({length:n},(_,i)=>{const defAv=typeof defaultAvatarFor==='function'?defaultAvatarFor(i>0?'hard':'',i):avOpts[i%avOpts.length].id;return `<div class="row"><span style="color:${PCOLORS[i]}">■</span><span id="avp${i}" class="avpick" title="Click to change avatar" onclick="cycleAvatar(${i})">${typeof renderAvatarSVG==='function'?renderAvatarSVG(defAv,'idle',40):''}</span><select id="av${i}" aria-label="Player ${i+1} avatar" ${i>0?'disabled':''} onchange="this.dataset.manual='1';syncAvatarPreview(${i})">${avOpts.map(a=>`<option value="${a.id}" ${a.id===defAv?'selected':''}>${esc(a.name)}</option>`).join('')}</select><input type="text" value="${i===0?'Player 1':'Player '+(i+1)}" id="nm${i}" aria-label="Player ${i+1} name"><select id="who${i}" aria-label="Player ${i+1} is" onchange="syncSeatAvatarLock(${i})"><option value="">Human</option><option value="easy">BIDEN (Easy)</option><option value="medium">BERNIE (Medium)</option><option value="hard" ${i>0?'selected':''}>TRUMP (Hard)</option><option value="overthrow">DESANTIS (Overthrow)</option><option value="online">Online friend</option></select></div>`}).join('')}
$('#np').onchange=drawNames;drawNames();
$('#start').onclick=()=>{const n=+$('#np').value;const kinds=Array.from({length:n},(_,i)=>$('#who'+i).value);const ai=kinds.map(k=>k&&k!=='online'?makeAI(k):null);
  const botSeen={};
  const names=Array.from({length:n},(_,i)=>$('#nm'+i).value.trim()||`Player ${i+1}`).map((nm,i)=>{if(!ai[i]||!/^Player \d$/.test(nm))return nm;const b=BOT_NAMES[ai[i].level]||ai[i].level.toUpperCase();botSeen[b]=(botSeen[b]||0)+1;return botSeen[b]>1?`${b} ${botSeen[b]}`:b});
  if(typeof netAssignSeats==='function'&&!netAssignSeats(kinds,names))return;
  const humans=kinds.filter(k=>!k).length;const avatars=Array.from({length:n},(_,i)=>$('#av'+i)?.value||(typeof defaultAvatarFor==='function'?defaultAvatarFor(kinds[i],i):'obama'));newGame(names,$('#handoff').checked&&humans>1,{ai,avatars,pool:$('#pool').value,sandbox:$('#sandbox').checked,vp:+$('#vpTarget').value||VP_DEFAULT});if(typeof netStartGuests==='function')netStartGuests()};
