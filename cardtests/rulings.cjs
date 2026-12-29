// Cases for the designer rulings of 2026-12-20 (R1..R20). Each ruling has at least one case that failed before the fix.
// Keys are NOT card names: the runner runs them like cards (subject:false where there is no single card under test).
module.exports=({t,V,OV,ACT,NP})=>{
const R={};
const NS={subject:false};
// ---- R1 paying vs losing popularity ----
R['R1 pay vs lose popularity']=[
  t('Panther: cannot pay 4 at -8 (would go below -10): no payment, no protection',{me:{hand:['Panther'],pop:-8}},[['play','S',0],['probe','cant',"A.tags.S.cants&&A.tags.S.cants.targetOpp||null"]],{d:{'me.pop':0},probe:{cant:null}},{subject:'Panther'}),
  t('Panther: paying down to exactly -10 is allowed',{me:{hand:['Panther'],pop:-6}},[['play','S',0],['probe','cant',"A.tags.S.cants&&A.tags.S.cants.targetOpp||null"]],{d:{'me.pop':-4},probe:{cant:'perm'}},{subject:'Panther'}),
  t('LOSING popularity is never blocked: -9 minus 3 clamps at -10',{opp:{pop:-9},d0:['Real Fake News']},[ACT()],{d:{'opp.pop':-1}},{subject:'Real Fake News'}),
];
// ---- R2 unaffordable costs cannot activate; the card is not used up ----
R['R2 unaffordable activation']=[
  t('Private Island Manager with $0: cannot activate, not marked used, nothing silenced',{me:{money:0},d0:['Private Island Manager',OV('o')]},[ACT(),['probe','q',"actEntries(A.tags.S,true).map(e=>e.used)"],['probe','pay',"actPayable(A.tags.S,G.players[0])"]],{card:{S:{act:false},o:{sil:false}},probe:{q:[true],pay:false}},{subject:'Private Island Manager'}),
  t('Private Island Manager with $1: pays and silences',{me:{money:1},d0:['Private Island Manager',OV('o')]},[ACT()],{d:{'me.money':-1},card:{o:{sil:true}}},{subject:'Private Island Manager',picks:['o']}),
];
// ---- R3 top of deck reshuffles the discard under the cards still in the deck ----
R['R3 deck top reshuffle']=[
  t('Manipulate 3 with 1 card in the deck: discard shuffled UNDER it, the old card stays on top',{me:{deck:['Rally'],discard:['Voter','Voter','Protestor']},d0:['Weather']},[ACT()],{check:[['deck refilled, Rally still on top (so Weather draws it)',a=>a.me.deck.length===3&&a.cards.Rally.loc==='me.hand'&&a.me.discard.length===0]]},{subject:'Weather'}),
  t('a "top of deck" target pool reshuffles an empty deck first (opponent deck empty, discard full)',{opp:{discard:['Voter']},d0:['Weather']},[['aprobe','top',"const x={p:me,card:A.tags.S,d:0,vars:{}};const r=await pickT(x,{kind:'card',where:'any',owner:'opp',zones:['top']},'x',null,{search:true});return r?def(r).name:null"]],{probe:{top:'Voter'}},{subject:'Weather'}),
];
// ---- R4 Manipulate X: one decision, choose keep/discard and the order ----
R['R4 Manipulate (surveil)']=[
  t('Manipulate 3: ONE prompt; discard the 2nd card, keep the others reordered (3rd on top, then 1st)',{me:{deck:['Voter','Protestor','Rally','Voter']},d0:['Weather']},[ACT()],{check:[NP(/Manipulate/,1),['order (Weather draws the new top, Rally)',a=>a.cards.Rally.loc==='me.hand'&&JSON.stringify(a.me.deck)==='["Voter","Voter#2"]'],['discarded Protestor',a=>a.me.discard.includes('Protestor')]]},{subject:'Weather',picks:[{manip:{discard:[1],keep:[2,0]}}]}),
  t('Manipulate: discarded cards fire "when discarded" (Ghostly Grifter +2 popularity)',{me:{deck:['Ghostly Grifter','Voter','Voter']},d0:['Weather']},[ACT()],{d:{'me.pop':2,'me.discard':1}},{subject:'Weather',picks:[{manip:{discard:[0]}}]}),
  t('Manipulate with fewer cards than X shows what exists (deck 2, discard 0, X=3)',{me:{deck:['Voter','Rally']},d0:['Weather']},[ACT()],{check:[NP(/Manipulate/,1),['kept both (one drawn by Weather)',a=>a.me.deck.length===1&&a.me.hand.length===1&&a.me.discard.length===0]]},{subject:'Weather'}),
];
// ---- R5 Voter Fraud / DD: gain only if a vote was removed ----
R['R5 remove then gain']=[
  t('Voter Fraud: no card has a vote -> no gain',{d0:['Voter Fraud',{c:'Rally',tag:'m',atkMod:2}]},[ACT()],{card:{S:{votes:0}}},{subject:'Voter Fraud'}),
  t('DD: no card has a vote -> no gain',{d0:['DD',{c:'Rally',tag:'m',atkMod:3}]},[ACT()],{card:{S:{votes:0}}},{subject:'DD'}),
];
// ---- R7 a card that leaves play and comes back can act again (Plane 2-4) ----
R['R7 per-activation flags reset']=[
  t('Plane 2-4 used, returned to hand and replayed in the same turn: both Activates available',{d0:['Plane 2-4']},[ACT(0),['moveTo','S','hand'],['play','S',0],['probe','u',"(G.ui={mode:'activate',p:0},actEntries(A.tags.S).map(e=>e.used))"]],{probe:{u:[false,false]}},{subject:'Plane 2-4',picks:['d1']}),
];
// ---- R8 Reveal flips all cards first, then fires the triggers ----
R['R8 simultaneous reveal']=[
  t('Viking (District A) sees a unit that is revealed AFTER it in the same Reveal',{d0:[{c:'Viking',fd:true}],d1:[{c:'Voter',tag:'v',fd:true}]},[['reveal']],{card:{v:{atk:1}}},NS),
  t('Viking (District B) sees a unit revealed BEFORE it (already worked)',{d0:[{c:'Voter',tag:'v',fd:true}],d1:[{c:'Viking',fd:true}]},[['reveal']],{card:{v:{atk:1}}},NS),
];
// ---- R9 Clean up: leavers go to the discard before Entrenched costs ----
R['R9 clean up order']=[
  t('Book Worm can purge a card that was in play this turn',{d0:['Book Worm',V('v')]},[['cleanup']],{loc:{v:'me.purged','Book Worm':'d0'}},NS),
];

// ---- R10 several Activates on a card played from another zone: the player chooses, no default ----
R['R10 which Activate']=[
  t('no option is pre-selected (primary) in the which-Activate prompt',{d0:['Plane 2-4']},[['aprobe','cap',"const old=window.choose;let cap=null;window.choose=async(t,o)=>{if(!cap&&/which Activate/.test(t)){cap=o.map(x=>!!x.primary);return o[1].value}return old(t,o)};try{await def(A.tags.S).act({p:me,card:A.tags.S,d:0})}finally{window.choose=old}return cap"]],{probe:{cap:[false,false]}},{subject:'Plane 2-4'}),
  t('only one legal Activate left: no question at all',{d0:[{c:'Plane 2-4',act:true}]},[['aprobe','cap',"A.tags.S.usedAct={0:true};const old=window.choose;let asked=false;window.choose=async(t,o)=>{if(/which Activate/.test(t)){asked=true;return o[0].value}return old(t,o)};try{await def(A.tags.S).act({p:me,card:A.tags.S,d:0})}finally{window.choose=old}return asked"]],{probe:{cap:false}},{subject:'Plane 2-4'}),
];
// ---- R12 reaching -10 locks the vote pickup for the turn; votes on their cards stay ----
R['R12 -10 lockout']=[
  t('hit -10 during the turn, climbed back: picks up nothing; votes stay on the card (Entrenched Panther)',{d0:['Panther',V('v')]},[['addPop','me',-10],['addPop','me',6],['election'],['probe','p','G.players[0].pop']],{probe:{p:-4},check:[['Panther keeps its votes (not spent)',(a)=>a.cards.Panther.votesOn===2],['no VP from the election (no votes picked up)',(a)=>a.me.vp===0&&a.opp.vp===2]]},NS),
  t('control: not locked out when popularity never reached -10: picks up and wins',{d0:['Panther',V('v')]},[['addPop','me',-9],['election']],{check:[['I won the presidency (+2 VP)',(a)=>a.me.vp===2]]},NS),
];
// ---- R11 overthrow is decided before votes are picked up; Panther's attack (from its votes) counts ----
R['R11 overthrow check']=[
  t('Panther wins District A through its votes (attack = votes) and I control all 3 Districts: overthrow before votes are picked up',{d0:['Panther',OV('o')],d1:[V('v')],d2:[V('w')]},[['election']],{check:[['overthrew (+2 VP, nobody voted)',(a)=>a.me.vp>=2],['log says OVERTHROWS',(a)=>a.log.some(l=>/OVERTHROWS/.test(l))]]},NS),
  t('popularity does not matter: at -10 popularity the overthrow still happens',{me:{pop:-10},d0:[V('a')],d1:[V('b')],d2:[V('c')]},[['election']],{check:[['overthrew',(a)=>a.me.vp>=2&&a.log.some(l=>/OVERTHROWS/.test(l))]]},NS),
  t('only 1 District more is not enough',{d0:[V('a')],d1:[OV('b')],d2:[V('c')]},[['election']],{check:[['no overthrow',(a)=>!a.log.some(l=>/OVERTHROWS/.test(l))]]},NS),
  t('2 Districts against 0, the third empty, is not enough',{d0:[V('a')],d1:[V('b')]},[['election']],{check:[['no overthrow',(a)=>!a.log.some(l=>/OVERTHROWS/.test(l))]]},NS),
];
// ---- R13 District control rewards come before any new policy ----
R['R13 rewards before new policy']=[
  t('Control: gain 2 popularity (old policy) is paid at Phase end, BEFORE the President enacts a new policy',{policy:{d0:{id:18,name:'Progressive policy 18',f:'Progressive',text:'Control: Gain 2 pop.',none:false}},d0:[V('v')]},[['phaseEndAll'],['election']],{d:{'me.pop':2},check:[['reward logged before the policy is enacted',(a)=>{const L=a.log.slice().reverse();const r=L.findIndex(l=>/gains 2 popularity/.test(l)),e=L.findIndex(l=>/enacts|discards the policy/.test(l));return r>=0&&e>r}]]},NS),
];
// ---- R14 control for buying held cards: snapshot at the end of the play phase ----
R['R14 buy control snapshot']=[
  t('I control the District at the end of the play phase; it is lost in the Election: I still count as its controller for buying',{d0:[V('v',{atkMod:1}),OV('o')]},[['snapctl'],['kill','v'],['election'],['probe','c','slotCtl(0)']],{probe:{c:0}},NS),
];
// ---- R15 1v1 (narrowed by the designer): only the Attack/votes from POPULARITY and from CORPORATIONS must go on your own cards; card abilities work as printed ----
R['R15 1v1 popularity/corp give only own']=[
  t('Ghostly Grifter purged (card ability): its +1 vote CAN go on the opponent unit in 1v1',{d0:['Ghostly Grifter',OV('o')]},[['purge','S']],{card:{o:{votes:1}}},{subject:'Ghostly Grifter',picks:['o']}),
  t('...and still on my own unit',{d0:['Ghostly Grifter',V('v'),OV('o')]},[['purge','S']],{card:{v:{votes:1},o:{votes:0}}},{subject:'Ghostly Grifter',picks:['v']}),
  t('harmful effects still target opponents: remove a vote (Voter Fraud)',{d0:['Voter Fraud',V('m',{atkMod:2}),OV('o',{votes:2})]},[ACT()],{card:{o:{votes:-1}}},{subject:'Voter Fraud',picks:['o']}),
  t('popularity +3 vote (1v1): the prompt offers only MY cards',{d0:[V('v'),OV('o')]},[['aprobe','o',"G.sim=false;const old=window.chooseCard;let r=null;window.chooseCard=async(t,f,x)=>{r=allInPlay().filter(f).map(c=>c.owner===0?'mine':'theirs').sort().join();return null};try{await popBonus(me,'up',3)}finally{window.chooseCard=old;G.sim=true;if(typeof popTagClear==='function')popTagClear()}return r"]],{probe:{o:'mine'}},NS),
  t('corporation votes (1v1): placeVotes offers only MY cards',{d0:[V('v'),OV('o')]},[['aprobe','o',"const old=window.chooseCard;let r=null;window.chooseCard=async(t,f,x)=>{r=allInPlay().filter(f).map(c=>c.owner===0?'mine':'theirs').sort().join();return null};try{await placeVotes(me,1,'corp')}finally{window.chooseCard=old}return r"]],{probe:{o:'mine'}},NS),
];

// ---- R19 +1 Attack placement uses the token-on-cursor style (bare prompt with the keyword), not the long banner ----
R['R19 placeAtk cursor style']=[
  t('placeAtk asks with bare:true and kw "+1 Attack" (human, real UI mode)',{d0:[V('v')]},[['aprobe','o',"G.sim=false;const old=window.chooseCard;let o=null;window.chooseCard=async(t,f,x)=>{o=x;return A.tags.v};try{await placeAtk(me,1,'corp')}finally{window.chooseCard=old;G.sim=true;if(typeof popTagClear==='function')popTagClear()}return o&&{bare:!!o.bare,kw:o.kw}"]],{probe:{o:{bare:true,kw:'+1 Attack'}},card:{v:{atkMod:1}}},NS),
  t('only a step that gives votes or attack gets the cursor token (amount kept); removing/negative does not',{d0:[V('v')]},[['probe','o',"JSON.stringify([tokOf({a:'modify',stat:'votes',n:2}),tokOf({a:'modify',stat:'atk',n:-1}),tokOf({a:'modify',stat:'votes',remove:true,n:1}),tokOf({a:'modify',stat:'atk',n:1})])"]],{probe:{o:'[{"k":"up","n":2},null,null,{"k":"down","n":1}]'}},NS),
];

// ---- R16 zoneAct legality: it must be able to do something; the once-per-turn use is spent only when it goes ahead ----
R['R16 zoneAct legality']=[
  t('Migrant Worker in the discard, no District has a corporation: cannot activate, not used up',{me:{discard:['Migrant Worker']},d0:[V('v')]},[['zact','S'],['probe','z','(A.tags.S.zaRound||0)'],['probe','can','canZoneAct(A.tags.S,G.players[0])']],{loc:{S:'me.discard'},probe:{z:0,can:false}},{subject:'Migrant Worker'}),
  t('Migrant Worker with a corporation: played into that District',{me:{discard:['Migrant Worker']},corps:{d1:[['me',1]]},d0:[V('v')]},[['zact','S']],{loc:{S:'d1'}},{subject:'Migrant Worker'}),
  t('Ghosts in the purge pile, no card has a vote: cannot activate, stays purged, not used up',{me:{purged:['Ghosts']},d0:[{c:'Rally',tag:'r'}]},[['zact','S'],['probe','z','(A.tags.S.zaRound||0)']],{loc:{S:'me.purged'},probe:{z:0}},{subject:'Ghosts'}),
  t('Ghosts: cancelling the target changes nothing and keeps the once-per-turn use',{me:{purged:['Ghosts'],deck:['Voter']},d0:[OV('o',{votes:1})]},[['zact','S'],['probe','z','(A.tags.S.zaRound||0)']],{loc:{S:'me.purged',o:'d0'},probe:{z:0}},{subject:'Ghosts',picks:['cancel']}),
  t('Ghosts: None on the target: it is shuffled in, nothing is purged, the once-per-turn use is spent',{me:{purged:['Ghosts'],deck:['Voter']},d0:[OV('o',{votes:1})]},[['zact','S'],['probe','z','(A.tags.S.zaRound||0)']],{loc:{S:'me.deck',o:'d0'},probe:{z:3}},{subject:'Ghosts',picks:['none']}),
];

// ---- R21 the Classified limit applies to every effect that classifies a card ----
R['R21 Classified limit']=[
  t('Redact (generic classify effect) on my own unit, my Classified 2/2: nothing moves, unit stays in play',{me:{classified:['Voter','Voter']},d0:['Redact',V('v')]},[ACT()],{loc:{v:'d0'},d:{'me.classified':0}},{subject:'Redact',picks:['v']}),
  t('Redact on an opponent unit whose owner has Classified 2/2: stays (the owner\'s zone is the one that counts)',{opp:{classified:['Voter','Voter']},d0:['Redact',OV('o')]},[ACT()],{loc:{o:'d0'}},{subject:'Redact',picks:['o']}),
  t('control: Redact with room (1/2) still classifies',{me:{classified:['Voter']},d0:['Redact',V('v')]},[ACT()],{loc:{v:'me.classified'}},{subject:'Redact',picks:['v']}),
];

// ---- R20 ICE: Activate: move target unit (a Citizen is killed instead). Phase End: if you are the President, classify this card ----
const ICEx={subject:'ICE'};
R['R20 ICE']=[
  t('Phase End as President: classified',{president:'me',d0:['ICE']},[['pe']],{loc:{S:'me.classified'}},ICEx),
  t('Phase End, not President: stays',{president:'opp',d0:['ICE']},[['pe']],{loc:{S:'d0'}},ICEx),
  t('Phase End as President, Classified already 2/2: ICE stays in play (Classified limit applies to every effect)',{president:'me',me:{classified:['Voter','Voter']},d0:['ICE']},[['pe']],{loc:{S:'d0'}},ICEx),
  t('Phase End as President, silenced: stays',{president:'me',d0:[{c:'ICE',sil:true}]},[['pe']],{loc:{S:'d0'}},ICEx),
  t('two ICE as President: both classified',{president:'me',d0:['ICE','ICE']},[['pe']],{check:[['both',a=>a.cards.ICE.loc==='me.classified'&&a.cards['ICE#2'].loc==='me.classified']]},ICEx),
  t('opponent President, my stolen ICE under opp control: opp is President -> classified (to its owner)',{president:'opp',d0:[{c:'ICE',o:'opp'}]},[['pe']],{check:[['left play',a=>!/^d/.test(a.cards.ICE.loc)]]},{subject:false}),
  t('Activate then Phase End as President: moves a non-Citizen then is classified',{president:'me',d0:['ICE',{c:'Rally',tag:'r'},OV('o')]},[ACT(),['pe']],{loc:{S:'me.classified'}},{...ICEx,picks:['o','d1']}),
  t('Activate with no other unit in play: nothing to target, ICE stays in play',{d0:['ICE']},[ACT()],{loc:{S:'d0'}},ICEx),
  t('Activate on a Citizen that cannot leave play: it stays',{d0:['ICE',{c:'Unhoused',o:'opp',tag:'p'}]},[ACT()],{loc:{p:'d0'}},{...ICEx,picks:['p']}),
  t('Activate on a Citizen: kills it (discard)',{d0:['ICE',OV('o')]},[ACT()],{loc:{o:'opp.discard'}},{...ICEx,picks:['o']}),
  t('Activate on a non-Citizen unit: moves it to another District',{d0:['ICE',{c:'Rally',o:'opp',tag:'r'}]},[ACT()],{loc:{r:['d1','d2']}},{...ICEx,picks:['r','d1']}),
  t('Activate on an Entrenched Citizen: killed anyway',{d0:['ICE',{c:'Protestor',o:'opp',tag:'p',entX:1}]},[ACT()],{loc:{p:'opp.discard'}},{...ICEx,picks:['p']}),
  t('Activate on an all-types unit (counts as a Citizen): killed or put in discard, never moved',{d0:['ICE',{c:'Ghostly Grifter',o:'opp',tag:'g'}]},[ACT()],{loc:{g:'opp.discard'}},{...ICEx,picks:['g']}),
  t('Classified by its own Phase End after an Activate: the used-Activate mark is cleared (can activate again if revealed later)',{president:'me',d0:['ICE',OV('o')]},[ACT(),['pe'],['probe','u','A.tags.S.activated']],{loc:{S:'me.classified'},probe:{u:false}},{...ICEx,picks:['o']}),
];

// ---- R17 Weed: a Progressive survives the Clean up that Weed's turn ends with, then leaves one turn later (Entrench 1). Paperclip District C purges from the discard. ----
R['R17 Weed Entrench 1 across Clean up']=[
  t('Progressive played after Weed stays through one Clean up, leaves at the next',{me:{hand:[{c:'Voter',fac:['Progressive']}]},d0:['Weed']},[['play','Voter',1],['cleanup'],['probe','a','G.districts[1].cards.some(c=>c.uid===A.tags.Voter.uid)'],['cleanup'],['probe','b','G.districts[1].cards.some(c=>c.uid===A.tags.Voter.uid)']],{probe:{a:true,b:false},loc:{Voter:'me.discard'}},{subject:false}),
  t('Progressive already in play when Weed arrives is granted Entrench 1 too',{me:{hand:['Weed']},d1:[{c:'Voter',fac:['Progressive'],tag:'p'}]},[['play','Weed',0]],{card:{p:{entX:'=1'}}},{subject:false}),
];
R['R17 Paperclip District C']=[
  t('Paperclip in District C: purges the chosen card from the discard, shown as a pile pick',{me:{hand:['Operative Paperclip'],discard:['Voter','Rally']}},[['play','S',2]],{loc:{Rally:'me.purged'},d:{'me.discard':-1,'me.purged':1}},{subject:'Operative Paperclip',picks:['Rally']}),
];
return R};
