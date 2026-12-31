// Regression cases for slice B (zone movement, Deep State). Same format as cases.cjs; run.cjs appends them to each card's cases.
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const V=(tag,x={})=>({c:'Voter',tag,...x});
const OV=(tag,x={})=>({c:'Voter',tag,o:'opp',...x});
const C={};
module.exports=C;
const NOPLAY=['probe','noplay',"(G.districts[0].policy={...POLICIES.find(p=>p.text==='Cards can not be played here.')},1)"];

// B1: Florida Man's "from a card effect"
C['Florida Man']=[
  t('discarded from hand by a card effect (AI): still plays',{me:{hand:['Florida Man']},d0:['AI']},[['act',0,'AI']],{loc:{S:['d0','d1','d2']}},{picks:['S','d1']}),
  t('at Clean up, other discard triggers still fire (Chinese Businesswoman)',{phase:'Clean up',me:{hand:['Chinese Businesswoman']}},[['discardHand','S']],{loc:{S:'me.discard'},d:{'d0.corps':1}},{subject:'Chinese Businesswoman',picks:['d0']})];

// B2: the Classify of Assassinate only applies to the unit that died from it
C['Assassinate']=[
  t('Resentment redirects the kill: no Classify offer, the original stays in play',{president:'me',d0:[OV('o'),V('m')],d1:['Assassinate',{c:'Resentment',o:'opp'}]},[['act',0,'Assassinate']],
    {loc:{o:'d0',m:'me.discard'},check:[['no Classify prompt',(a,b,r)=>!r.trace.some(x=>/classified|classify/i.test(x))]]},{picks:['o','m','Yes'],subject:'Assassinate'}),
  t('the kill cannot happen (Unhoused cannot leave play): no Classify offer',{president:'me',d0:[{c:'Unhoused',o:'opp'}],d1:['Assassinate']},[['act',0,'Assassinate']],
    {loc:{Unhoused:'d0'},check:[['no Classify prompt',(a,b,r)=>!r.trace.some(x=>/classify/i.test(x))]]},{picks:['Unhoused','Yes'],subject:'Assassinate'})];

// B3: "here" never plays into another District
C['Exorcist']=[
  t('cards cannot be played in its District: nothing happens',{me:{purged:['Voter']},d0:['Exorcist']},[NOPLAY,['pe']],{loc:{Voter:'me.purged'},d:{'me.pop':0}},{picks:['Voter','d1'],subject:'Exorcist'})];

// B4: Deep State moves a card AFTER it has arrived (and after the ability that moved it has finished).
const DS=(n,setup,run,expect,x={})=>t(n,setup,run,expect,{subject:'Deep State',...x});
const asked=(a,b,r)=>r.trace.filter(x=>/went to .*(Pay 1 popularity to move|Move) it to/.test(x));
const NEVER=['never offered',(a,b,r)=>!asked(a,b,r).length];
const ASKED=n=>[`offered ${n}x`,(a,b,r)=>asked(a,b,r).length===n];
const BOARD=(extra={},me={})=>({president:'opp',me:{pop:3,...me},d0:['Deep State',OV('o')],d1:['Assassinate'],...extra});
const KILL=['act',0,'Assassinate'];
C['Deep State']=[
  DS('kill, then to hand: costs 1 popularity, the kill trigger still fires (Insurance CEO draw)',{president:'opp',me:{pop:3,deck:['Voter']},d0:['Deep State','Insurance CEO',OV('o')],d1:['Assassinate']},[KILL],
    {d:{'me.pop':-1,'me.hand':1},loc:{o:'opp.hand'},check:[ASKED(2)]},{picks:['o','Hand','me']}),
  DS('the discard ability still happens (Chinese Businesswoman discarded by AI, then sent to the purge pile)',{me:{pop:3,hand:['Chinese Businesswoman']},d0:['Deep State','AI']},[['act',0,'AI']],
    {d:{'me.pop':-1,'d2.corps':1},loc:{'Chinese Businesswoman':'me.purged'}},{picks:['Chinese Businesswoman','Purge','d2']}),
  DS('to In Play: played under its owner\'s control, popularity added, activated',BOARD({d0:['Deep State',{c:'AI',o:'opp'}],opp:{pop:0,hand:['Voter']}}),[KILL],
    {d:{'me.pop':-1,'opp.pop':-1,'opp.money':2},loc:{AI:'d2','Voter':'opp.discard'},card:{AI:{ctl:'opp',act:true}}},{picks:['AI','In play','d2','Activate','Voter']}),
  DS('GOD can be Classified; only zones it can go to are offered',{me:{pop:3,discard:['Voter']},d0:['Deep State','Exorcist'],opp:{purged:['GOD']}},[['aprobe','z',"const c=opp.purged[0];return moveZonesFor({c,to:'purge'})"]],
    {probe:{z:['play','hand','top','discard','classified']}}),
  DS('full Classified: not offered; a card already in the zone is not offered',{me:{pop:3,classified:['Protestor','Rally']},d0:['Deep State','AI'],d1:[V('v')]},[['aprobe','z',"const c=G.districts[1].cards[0];return moveZonesFor({c,to:'play'})"]],
    {probe:{z:['hand','top','discard','purge']}}),
  DS('a card drawn by a card effect is offered',{me:{pop:3,deck:['Protestor']},d0:['Deep State','AI']},[['aprobe','y',"await runAbility(G.districts[0].cards[1],{on:'phaseEnd',quiet:true,do:[{a:'draw',n:1,who:'me'}]},me);return 1"]],
    {d:{'me.pop':-1},loc:{Protestor:'me.classified'},check:[ASKED(1)]},{picks:['Classified']}),
  DS('a self-purge is offered, and Deep State\'s own move is not offered again (no loop)',{me:{pop:5},d0:['Deep State','Alcohol','Fast Food']},[['act',0,'Alcohol']],
    {d:{'me.pop':-1},loc:{'Fast Food':'me.hand'},check:[ASKED(1)]},{picks:['Fast Food','Hand','Hand']}),
  DS('declined: the card stays, nothing paid',BOARD(),[KILL],{d:{'me.pop':0},loc:{o:'opp.discard'},check:[ASKED(1)]},{picks:['o','No']}),
  DS('paying down to exactly -10 is fine',BOARD({},{pop:-9}),[KILL],{d:{'me.pop':-1},loc:{o:'opp.hand'}},{picks:['o','Hand']}),
  DS('not enough popularity: not offered',BOARD({},{pop:-10}),[KILL],{loc:{o:'opp.discard'},check:[NEVER]},{picks:['o','Hand']}),
  DS('two cards at once: "No to all" declines the rest',{me:{pop:3,deck:['Voter','Protestor']},d0:['Deep State','AI Polycule'],d1:['Unalive Vest',V('a'),V('b')]},[['aprobe','y',"await runAbility(G.districts[0].cards[1],{on:'phaseEnd',quiet:true,do:[{a:'draw',n:2,who:'me'}]},me);return me.hand.length"]],
    {probe:{y:2},d:{'me.pop':0},check:[ASKED(1)]},{picks:['No to all']}),
  DS('two Deep States each offer once',{president:'opp',me:{pop:5},d0:['Deep State','Deep State',OV('o')],d1:['Assassinate']},[KILL],{d:{'me.pop':-2},loc:{o:'opp.purged'},check:[ASKED(2)]},{picks:['o','Hand','Purge']}),
  DS('an opponent\'s card effect is not mine: no offer',{me:{pop:3},d0:['Deep State',V('m')],d1:[{c:'Assassinate',o:'opp'}]},[['act',0,'Assassinate',{by:'opp'}]],{loc:{m:'me.discard'},check:[NEVER]},{picks:['m','Hand']}),
  DS('Clean up and District moves are not offered',{me:{pop:3},d0:['Deep State','Adderall',V('m')]},[['act',0,'Adderall'],['cleanup']],{d:{'me.pop':0},check:[NEVER]},{picks:['Move target unit','m','d1','Hand']}),
  DS('Unalive Vest: the purge really happens first, then the second kill',{me:{pop:5},d0:['Deep State','Unalive Vest',V('m'),OV('o')]},[['act',0,'Unalive Vest']],{d:{'me.pop':-1},loc:{m:'me.hand',o:'opp.discard'}},{picks:['Purge target unit','m','o','Hand','No']}),
  DS('a hidden card drawn by the opponent is not named to anyone',{me:{pop:3},opp:{deck:['Protestor']},d0:['Deep State','AI']},[['aprobe','y',"await runAbility(G.districts[0].cards[1],{on:'phaseEnd',quiet:true,do:[{a:'draw',n:1,who:'opponents'}]},me);return me.pop"]],
    {probe:{y:2},loc:{Protestor:'opp.deck'},check:[['prompt and log do not name it',(a,b,r)=>![...asked(a,b,r),...a.log].some(x=>/Protestor/.test(x))]]},{picks:['Top of deck']}),
  DS('bots never use it',BOARD({},{}),[['aprobe','y',"me.ai={}; return 1"],KILL],{loc:{o:'opp.discard'},check:[NEVER]},{picks:['o','Hand']})
];
