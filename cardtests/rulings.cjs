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
  t('Manipulate 3 with 1 card in the deck: discard shuffled UNDER it, the old card stays on top',{me:{deck:['Rally'],discard:['Voter','Voter','Protestor']},d0:['Weather']},[ACT()],{check:[['deck refilled, Rally still on top',a=>a.me.deck.length===4&&a.me.deck[0]==='Rally'&&a.me.discard.length===0]]},{subject:'Weather'}),
  t('a "top of deck" target pool reshuffles an empty deck first (opponent deck empty, discard full)',{opp:{discard:['Voter']},d0:['Weather']},[['aprobe','top',"const x={p:me,card:A.tags.S,d:0,vars:{}};const r=await pickT(x,{kind:'card',where:'any',owner:'opp',zones:['top']},'x',null,{search:true});return r?def(r).name:null"]],{probe:{top:'Voter'}},{subject:'Weather'}),
];
// ---- R4 Manipulate X: one decision, choose keep/discard and the order ----
R['R4 Manipulate (surveil)']=[
  t('Manipulate 3: ONE prompt; discard the 2nd card, keep the others reordered (3rd on top, then 1st)',{me:{deck:['Voter','Protestor','Rally','Voter']},d0:['Weather']},[ACT()],{check:[NP(/Manipulate/,1),['order',a=>JSON.stringify(a.me.deck)==='["Rally","Voter","Voter#2"]'||JSON.stringify(a.me.deck)==='["Rally","Voter"]'||(a.me.deck[0]==='Rally'&&a.me.deck[1]==='Voter'&&a.me.deck.length===3)],['discarded Protestor',a=>a.me.discard.includes('Protestor')]]},{subject:'Weather',picks:[{manip:{discard:[1],keep:[2,0]}}]}),
  t('Manipulate: discarded cards fire "when discarded" (Ghostly Grifter +2 popularity)',{me:{deck:['Ghostly Grifter','Voter','Voter']},d0:['Weather']},[ACT()],{d:{'me.pop':2,'me.discard':1}},{subject:'Weather',picks:[{manip:{discard:[0]}}]}),
  t('Manipulate with fewer cards than X shows what exists (deck 2, discard 0, X=3)',{me:{deck:['Voter','Rally']},d0:['Weather']},[ACT()],{check:[NP(/Manipulate/,1),['kept both',a=>a.me.deck.length===2]]},{subject:'Weather'}),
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
return R};
