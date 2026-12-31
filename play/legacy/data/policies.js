// Policies as rule data (the 28 real policies from Colin's Canva). Same rule format as cards (data/rules.js): triggers, conditions/expressions, steps (primitives/keywords) and persistent MODS.
// A policy applies to the District it is enacted in: its abilities run with that District as "here" (persistent mods use scope 'district').
// Policy-only look: f (faction = colour), text (printed, {money} {vote} {pop} {atk} {corp} are icons), optional yield {res,n} = what a corporation Activate gives here
// (default from the faction in POLICY_FACTIONS). Rule triggers (engine.js TRIGGERS): turnStart, phaseEnd (end of turn, for the District), controllerPhaseEnd (same, only if someone controls it, runs for them),
// electionStart, whenever <event>, persistent (MODS: shopSlots, playLimit, keepVotes, freeClassified, controlByPop, noChoose, corpCap, extraAct, enterAtk, enterGain, entrench, stripEntrench, gainFaction, grantAct ...).
// The in-game rules editor lists policies under "Policies" and saves edits like card edits (race-card-rules-v1, key = policy name).
const POLICY_FACTIONS={Fascist:{bg:'#e9b3b3',yield:{res:'atk',n:1}},Foreigner:{bg:'#b5ee8f',yield:{res:'money',n:1}},Corporate:{bg:'#dedede',yield:{res:'money',n:1}},Progressive:{bg:'#89c2e6',yield:{res:'pop',n:2}},Conspiracy:{bg:'#dcaee6',yield:{res:'votes',n:1}},None:{bg:'#f1eee6',yield:null}};
const PFAC=POLICY_FACTIONS;
const NO_POLICY={id:0,f:'None',none:true,text:'No policy yet.'};
const POLICY_DATA=(()=>{
const M=(mod,p={})=>({on:'persistent',mod,scope:'district',...p});
const T=(kind='unit',where='here',owner='me',x={})=>({kind,where,owner,quiet:true,...x});
const ctl=(...do_)=>({on:'controllerPhaseEnd',do:do_});
const gain=(res,n)=>({a:'gain',res,n,who:'me'});
const FORCE_PURGE={a:'moveZone',search:true,force:true,n:1,min:1,to:'purge'};
return [
  {f:'Corporate',text:'No effect.',yield:{res:'money',n:2},abilities:[]},
  {f:'Foreigner',text:'At the start of turn the player with the most VP plays an AI here.',abilities:[{on:'turnStart',do:[{a:'createCard',to:'play',where:'here',who:'mostVP',later:true}]}]},
  {f:'Foreigner',text:'Foreigner cards here have Entrenched.',abilities:[M('entrench',{faction:'Foreigner',faceUp:true})]},
  {f:'Foreigner',text:'Control: Purge a card you control from play or discard.',abilities:[ctl({...FORCE_PURGE,tgt:T('card','any','me',{zones:['play','discard']})})]},
  {f:'Corporate',text:'Holds 1 shop card. Control: Buy the shop card here for free.',abilities:[M('shopSlots',{n:1,buy:false}),ctl({a:'moveZone',from:'slot',to:'bought',n:1})]},
  {f:'Corporate',text:'Holds 2 shop cards. Control: May buy shop cards here.',abilities:[M('shopSlots',{n:2,buy:true})]},
  {f:'Corporate',text:'Corporate cards played here give 1 {money}.',abilities:[M('enterGain',{res:'money',n:1,faction:'Corporate'})]},
  {f:'Fascist',text:'Fascist cards here have Activate: Purge a card you control here.',abilities:[M('grantAct',{gfac:'Fascist',quiet:true,do:[{...FORCE_PURGE,tgt:T('card','here','me',{zones:['play']})}]})]},
  {f:'Fascist',text:'Units played here gain +1 {atk}.',abilities:[M('enterAtk',{n:1})]},
  {f:'Fascist',text:"Players can't pick up {vote} here.",abilities:[M('keepVotes')]},
  {f:'Fascist',text:'Each player may only play 1 card here a turn.',abilities:[M('playLimit',{n:1})]},
  {f:'Conspiracy',text:'Classified cards played here do not cost {pop}.',abilities:[M('freeClassified')]},
  {f:'Conspiracy',text:'Cards here have the Conspiracy type in addition to their other types.',abilities:[M('gainFaction',{gfac:'Conspiracy'})]},
  {f:'Conspiracy',text:'Control: Classify the top card of deck.',abilities:[ctl({a:'moveZone',from:'top',to:'classified',n:1,cap:2})]},
  {f:'Conspiracy',text:'Each player with the least VP may activate a card here twice.',abilities:[M('extraAct',{n:1,who:'leastVP'})]},
  {f:'Conspiracy',text:'Control: Gain +1 {vote}.',abilities:[ctl(gain('votes',1))]},
  {f:'Progressive',text:'Progressive units played here gain +1 {atk}.',abilities:[M('enterAtk',{n:1,faction:'Progressive'})]},
  {f:'Progressive',text:'Control: Gain 2 {pop}.',abilities:[ctl(gain('pop',2))]},
  {f:'Progressive',text:'Control of this District is determined by {pop} of the cards in it.',abilities:[M('controlByPop')]},
  {f:'Progressive',text:'Cards here cannot be targeted.',abilities:[M('noChoose')]},
  {f:'Progressive',text:'No {corp} can be created or sold here.',abilities:[M('corpCap',{n:0})]},
  {f:'Corporate',text:'Control: Gain 1 {money}.',abilities:[ctl(gain('money',1))]},
  {f:'Corporate',text:'Start of Election: each player may swap 1 of their cards here for the top card of their deck.',abilities:[{on:'electionStart',do:[{a:'forEach',over:'players',who:'each',do:[{a:'swap',with:'deckTop',may:true,if:{and:[{cmp:[{count:{where:'hereOnly',owner:'me'}},'>',0]},{v:'me.hasTop'}]},tgt:T('card','here','me')}]}]}]},
  {f:'Foreigner',text:'Each player who does not control this District gains 1 {money}.',abilities:[{on:'phaseEnd',do:[{a:'gain',res:'money',n:1,who:'nonCtl'}]}]},
  {f:'Foreigner',text:'Phase end: Each player with the least VP may choose a card here to gain Entrench 1.',abilities:[{on:'phaseEnd',do:[{a:'forEach',over:'players',who:'leastVP',if:{cmp:[{count:{where:'hereOnly'}},'>',0]},do:[{a:'modify',stat:'entX',n:1,tgt:T('card','here','any',{optional:true})}]}]}]},
  {f:'Fascist',text:'Cards can not be played here.',abilities:[M('playLimit',{n:0})]},
  {f:'Fascist',text:'Control: Other Districts +1 {atk}.',abilities:[ctl({a:'forEach',over:'districts',other:true,do:[{a:'modify',stat:'atk',n:1,on:'target',tgt:T('unit','here','me')}]})]},
  {f:'Fascist',text:'Cards here lose Entrench.',abilities:[M('stripEntrench')]}
].map((p,i)=>({...p,id:i+1,name:`${p.f} policy ${i+1}`}));
})();
const POLICY_RULES=Object.fromEntries(POLICY_DATA.map(p=>[p.name,{abilities:p.abilities}]));
// What a game keeps of a policy (plain data, safe for online play snapshots). Its rule is looked up by id (POLDEFS in engine.js).
const polInst=p=>{const o={id:p.id,name:p.name,f:p.f,text:p.text};if(p.yield)o.yield=p.yield;return o};
const POLICIES=POLICY_DATA.map(polInst);
