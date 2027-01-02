// Per-card behaviour cases. Expectations come from the PRINTED CARD TEXT (data/card-text.txt/.js) and the audit
// (reports/card-rules-audit.md), NOT from what the code does. A card that fails on baseline is a baseline failure.
//
// Case = {n, setup, run, picks, expect, [manual], [note], [skip]}
//  setup  : {me:{money,pop,vp,hand,deck(top first),discard,purged,classified}, opp:{...}, d0:[...],d1:[...],d2:[...],
//            corps:{d0:[['me'|'opp',value]]}, president:'me'|'opp', policy:{d0:{...}}, shop:[names], shopDeck:[names (top first)]}
//           cards: 'Name' | 'opp:Name' (owner; districts default to me) | {c:'Name',tag,o:'opp',votes,atkMod,fac:['Fascist'],entX,act,sil,fd}
//           tags: first copy = 'Name', later copies 'Name#2'... or explicit tag. 'S' = the card under test (first copy of its own name).
//           In districts cards are face up.  Players: me = seat 0, opp = seat 1.
//  run    : steps: ['act',i,tag='S',{by}] activate the i-th Activate (UI path); ['grant',tag,'Source'] granted Activate;
//           ['zact',tag,i] Activate from hand/discard/purge; ['pe'] all Phase End abilities; ['play',tag,d] reveal into District d (no pop);
//           ['playClassified',tag]; ['kill',tag]; ['discardEffect',tag]; ['discardHand',tag]; ['purge',tag]; ['moveTo',tag,zone];
//           ['buy','Card',{by}]; ['entCosts']; ['forced']; ['set','me.money',n]; ['addPop','me',n]; ['probe',name,expr]
//  picks  : scripted answers consumed in order by every prompt (choose option text/tag, card tag, 'd1', 'me'/'opp', 'none').
//           Unscripted prompts take the default (primary option / first candidate).
//  expect : {d:{'me.money':+2,'opp.hand':-1,'d0.corps':+1}  (deltas; '=n' absolute)
//            loc:{tag:'opp.discard'|'d1'|['d0','d1']}, card:{tag:{atk:+1,votes:+1,votesOn:'=1',ent:true,sil:true,act:true,ctl:'me',fac:'X'}},
//            ctl:{d0:'me'|'opp'|null}, corps:{d0:['me']}, eq:{'me.skipDiscard':true}, same:['me.money'], probe:{..}, check:[[label,(after,before,run)=>bool]]}
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const V=(tag,x={})=>({c:'Voter',tag,...x});               // plain 1-atk Citizen unit, no abilities (1 static vote)
const OV=(tag,x={})=>({c:'Voter',tag,o:'opp',...x});       // opponent's
const ACT=(i=0)=>['act',i];
const NP=(re,n)=>[`${n} prompts matching ${re}`,(a,b,r)=>r.trace.filter(x=>re.test(x)).length===n];
const ENT=(name,n=1)=>t(`Entrench ${n} on play`,{me:{hand:[name]},d1:[V('x')]},[['play','S',0]],{card:{S:{ent:true,entX:'='+n}}});
const ENT_ALWAYS=(name)=>t('Entrenched: stays in play at clean up',{d0:[name]},[],{card:{S:{ent:true}}});
const C={};
module.exports=C;

C['5G Tower']=[
  t('move target card + gain $1',{d0:['5G Tower',OV('ov')]},[ACT()],{loc:{ov:'d1'},d:{'me.money':1}},{picks:['Move target card','ov','d1']}),
  t('move target corporation + gain $1',{corps:{d0:[['opp',1]]},d0:['5G Tower']},[ACT()],{d:{'d0.corps':-1,'d1.corps':1,'me.money':1}},{picks:['Move target corporation','d1']}),
  ENT('5G Tower')];
C['Adderall']=[
  t('move target unit you control',{d0:['Adderall',V('m'),OV('o')]},[ACT()],{loc:{m:'d1',o:'d0'}},{picks:['Move target unit','m','d1']}),
  t('move target corporation you control',{corps:{d0:[['me',1],['opp',1]]},d0:['Adderall']},[ACT()],{d:{'d0.corps':-1,'d1.corps':1},check:[['my corp moved (opp corp stays)',a=>a.d1.corps[0]&&a.d1.corps[0].o==='me'&&a.d0.corps[0].o==='opp']]},{picks:['corporation','d1']})];
C['Adrenochrome']=[
  t('purge my unit; my units gain atk equal to its atk',{d0:['Adrenochrome',V('v1',{atkMod:2}),V('v2'),OV('o')]},[ACT()],{loc:{v1:'me.purged'},card:{v2:{atk:3},o:{atk:0}}},{picks:['Purge a unit','v1']}),
  t('purge the top card of my deck: a unit there counts with its printed atk',{me:{deck:['Satan','Voter']},d0:['Adrenochrome',V('v')]},[ACT()],{loc:{Satan:'me.purged'},d:{'me.deck':-1},card:{v:{atk:6}}},{picks:['top card']}),
  t('purge the top card of my deck: a non-unit gives 0',{me:{deck:['Cancel']},d0:['Adrenochrome',V('v')]},[ACT()],{loc:{Cancel:'me.purged'},card:{v:{atk:0}}},{picks:['top card']})];
C['AI']=[
  t('discard a card from hand, gain $2',{me:{hand:['Voter']},d0:['AI']},[ACT()],{d:{'me.money':2,'me.hand':-1,'me.discard':1}}),
  t('no card in hand: no money',{d0:['AI']},[ACT()],{d:{'me.money':0}})];
C['AI Creative Cosiety']=t('create a corp; each player plays an AI',{d0:['AI Creative Cosiety']},[ACT()],{d:{'d0.corps':1},check:[['two AIs in play',a=>/^d/.test(a.cards['new:AI']?.loc)&&/^d/.test(a.cards['new:AI#2']?.loc)],['one AI each',a=>a.cards['new:AI']?.ctl!==a.cards['new:AI#2']?.ctl]]});
C['AI Polycule']=[
  t('play two AI',{d0:['AI Polycule']},[ACT()],{check:[['two AIs in play',a=>/^d/.test(a.cards['new:AI']?.loc)&&/^d/.test(a.cards['new:AI#2']?.loc)],['both mine',a=>a.cards['new:AI']?.ctl==='me'&&a.cards['new:AI#2']?.ctl==='me']]}),
  t('Parasites are also Progressive',{d0:['AI Polycule','AI','opp:AI']},[],{card:{AI:{fac:'Progressive'},'AI#2':{fac:'Progressive'}}})];
C['Alcohol']=[
  t('trigger Phase End + Activate another card you control, purge it (Fast Food)',{d0:['Alcohol','Fast Food']},[ACT()],{d:{'d0.corps':1},loc:{'Fast Food':'me.purged'}},{picks:['Fast Food']}),
  t('trigger its Phase End (Victim: not controlling -> draw)',{me:{deck:['Voter']},d0:['Alcohol','Victim',OV('o',{atkMod:5})]},[ACT()],{d:{'me.hand':1},loc:{Victim:'me.purged'}},{picks:['Victim']})];
C['Alien']=[
  t('put target card in play on top of its controller\'s deck',{opp:{deck:['Protestor']},d0:['Alien',OV('ov')]},[ACT()],{loc:{ov:'opp.deck'},eq:{'opp.deck.0':'ov'}},{picks:['ov']}),
  t('target card in a discard pile (any zone)',{opp:{discard:['Protestor'],deck:['Voter']},d0:['Alien']},[ACT()],{loc:{Protestor:'opp.deck'},eq:{'opp.deck.0':'Protestor'}},{picks:['Protestor']}),
  t('target card in hand (any zone)',{opp:{hand:['Protestor']},d0:['Alien']},[ACT()],{loc:{Protestor:'opp.deck'}},{picks:['Protestor']})];
C['All Natural Test']=t('double each of my units attack (not the opponent\'s)',{d0:['All Natural Test',V('m'),OV('o')]},[],{card:{m:{atk:'=2'},o:{atk:'=1'}}});
C['Antifa']=[
  t('Activate: not controlling: draw, then discard a card',{me:{deck:['Voter'],hand:['Rally']},d0:['Antifa',OV('o',{atkMod:5})]},[ACT()],{d:{'me.hand':0,'me.discard':1}},{picks:['Rally']}),
  t('Activate: I control the District: draw, no discard',{me:{deck:['Voter'],hand:['Rally']},d0:['Antifa']},[ACT()],{d:{'me.hand':1,'me.discard':0}})];
C['Anunnaki']=[
  t('exactly 3 units here: take control of target unit here, it gains Entrenched',{d0:['Anunnaki',V('m'),OV('o')]},[ACT()],{card:{o:{ctl:'me',ent:true}}},{picks:['o']}),
  t('not exactly 3 units: nothing',{d0:['Anunnaki',OV('o')]},[ACT()],{card:{o:{ctl:'opp'}}},{picks:['o']})];
C['Assassinate']=[
  t('kill target unit',{president:'opp',d0:[OV('o')],d1:['Assassinate']},[ACT()],{loc:{o:'opp.discard'}},{picks:['o'],subject:'Assassinate'}),
  t('President may Classify it',{president:'me',d0:[OV('o')],d1:['Assassinate']},[ACT()],{loc:{o:'opp.classified'}},{picks:['o','Yes'],subject:'Assassinate'}),
  t('not President: stays in discard',{president:'opp',d0:[OV('o')],d1:['Assassinate']},[ACT()],{loc:{o:'opp.discard'}},{picks:['o'],subject:'Assassinate'})];
C['Assassination Attempt']=[
  t('1 vote if I control this District',{d0:['Assassination Attempt',V('m')]},[],{card:{S:{votesOn:'=1'}}}),
  t('0 votes if I do not control it',{d0:['Assassination Attempt',OV('o')]},[],{card:{S:{votesOn:'=0'}}}),
  t('my units played here gain +1 attack',{me:{hand:['Voter']},d0:['Assassination Attempt']},[['play','Voter',0]],{card:{Voter:{atk:'=2'}}}),
  t('units played in another District do not',{me:{hand:['Voter']},d0:['Assassination Attempt']},[['play','Voter',1]],{card:{Voter:{atk:'=1'}}})];
C['Asylum Seeker']=t('put all cards of target player\'s deck into their discard',{opp:{deck:['Voter','Protestor','Rally']},d0:['Asylum Seeker']},[ACT()],{d:{'opp.deck':-3,'opp.discard':3}},{picks:['opp']});
C['Auto Gecko']=[
  t('Activate: purge top card of my deck',{me:{deck:['Voter','Protestor']},d0:['Auto Gecko']},[ACT()],{d:{'me.purged':1,'me.deck':-1},eq:{'me.purged.0':'Voter'}}),
  t('negative pop: must activate (forced)',{me:{pop:-2,deck:['Voter']},d0:['Auto Gecko']},[['forced']],{d:{'me.purged':1}}),
  t('non-negative pop: not forced',{me:{pop:2,deck:['Voter']},d0:['Auto Gecko']},[['forced']],{d:{'me.purged':0}})];
C['Baby Rattler']=t('for each player kill target unit they control',{d0:['Baby Rattler',V('m'),OV('o')]},[ACT()],{loc:{m:'me.discard',o:'opp.discard'}},{picks:['m','o']});
C['Ban Shrooms']=t('remove 1 vote, classify the top card of my deck (no Manipulate)',{me:{deck:['Voter','Protestor','Rally']},d0:['Ban Shrooms',OV('o',{votes:2})]},[ACT()],{card:{o:{votes:-1}},d:{'me.classified':1,'me.deck':-1},loc:{Voter:'me.classified'},check:[NP(/Manipulate/,0)]},{picks:['o']});
C['Bat']=[
  t('Activate: move',{d0:['Bat']},[ACT()],{loc:{S:'d1'}},{picks:['d1']}),
  t('put in discard by a card effect: kill all units in target District',{d0:['Bat'],d1:[V('m'),OV('o')]},[['discardEffect','S']],{loc:{m:'me.discard',o:'opp.discard'}},{picks:['d1']}),
  t('put in discard from hand: kill all units in target District',{me:{hand:['Bat']},d1:[V('m'),OV('o')]},[['discardHand','S']],{loc:{m:'me.discard',o:'opp.discard'}},{picks:['d1']})];
C['Battle Droid']=[
  t('buy: purge a Parasite from discard as extra cost',{me:{money:2,discard:['AI']},shop:[]},[['buy','Battle Droid']],{loc:{AI:'me.purged'},d:{'me.money':-2},check:[['bought into discard (Foreigner)',a=>a.bought===true]]},{picks:['Yes','AI'],subject:false}),
  t('buy impossible without a Parasite',{me:{money:2,discard:['Voter']}},[['buy','Battle Droid']],{d:{'me.money':0},check:[['not bought',a=>a.bought===false]]},{subject:false}),
  t('Activate: shuffle target card into its controller\'s deck (no new AI)',{opp:{deck:['Protestor']},d0:['Battle Droid',OV('ov')]},[ACT()],{loc:{ov:'opp.deck'},check:[['no AI',a=>!a.cards['new:AI']]]},{picks:['ov']}),
  t('Activate: a card I took control of is shuffled into MY deck (Colin: controller, no owner)',{d0:['Battle Droid',OV('ov')]},[['probe','x',"takeControl(A.tags.ov,G.players[0],'leaves')"],ACT()],{loc:{ov:'me.deck'}},{picks:['ov'],subject:'Battle Droid'}),
  t('Activate: my card that the opponent took control of is shuffled into THEIR deck',{d0:['Battle Droid',V('v')]},[['probe','x',"takeControl(A.tags.v,G.players[1],'leaves')"],ACT()],{loc:{v:'opp.deck'}},{picks:['v'],subject:'Battle Droid'})];
C['Bear']=[
  t('whenever I buy: may purge a card from my discard',{me:{money:0,discard:['Protestor']},d0:['Bear']},[['buy','Voter']],{loc:{Protestor:'me.purged'}},{picks:['Yes','Protestor']}),
  t('Entrenched if less than $3',{me:{money:2},d0:['Bear']},[],{card:{S:{ent:true}}}),
  t('not Entrenched with $3 or more',{me:{money:3},d0:['Bear']},[],{card:{S:{ent:false}}})];
C['Black Bloc']=[
  t('counts as being in all Districts',{d0:[{c:'Black Bloc',atkMod:3}]},[],{ctl:{d0:'me',d1:'me',d2:'me'}}),
  t('PE: classify target Progressive',{d0:['Black Bloc',OV('o',{fac:['Progressive']})]},[['pe']],{loc:{o:'opp.classified'}},{picks:['o']})];
C['Blonde']=ENT_ALWAYS('Blonde');
C['Book Worm']=[
  t('atk equals cards in my purge pile',{me:{purged:['Voter','Voter','Protestor']},d0:['Book Worm']},[],{card:{S:{atk:'=3'}}}),
  t('Entrenched: pay by purging a card from discard',{me:{discard:['Protestor']},d0:['Book Worm']},[['entCosts']],{loc:{Protestor:'me.purged'},card:{S:{ent:true}}}),
  t('cannot stay Entrenched with empty discard',{d0:['Book Worm']},[['entCosts']],{card:{S:{ent:false}}})];
C['Russian Bot']=t('discard a card from hand: another unit here gains +2 votes',{me:{hand:['Protestor']},d0:['Russian Bot',V('o')]},[ACT()],{loc:{Protestor:'me.discard'},card:{o:{votes:2}}},{picks:['o','Protestor']});
C['Bull']=[
  t('once per turn when you would buy: may refresh shop slots (available while in play)',{d0:['Bull']},[['probe','can','A.canBull(me)']],{probe:{can:true}}),
  t('(control) not available without Bull',{d0:['Voter']},[['probe','can','A.canBull(me)']],{probe:{can:false}},{subject:false}),
  t('Entrenched if more than $4',{me:{money:5},d0:['Bull']},[],{card:{S:{ent:true}}}),
  t('not Entrenched with $4 or less',{me:{money:4},d0:['Bull']},[],{card:{S:{ent:false}}})];
C['Bureaucrat']=[
  t('Activate: create a corporation',{d0:['Bureaucrat']},[ACT(0)],{d:{'d0.corps':1}}),
  t('Activate: move cards equal to corporations here',{corps:{d0:[['me',1],['me',1]]},d0:['Bureaucrat',V('v1'),V('v2'),V('v3')]},[ACT(1)],{check:[['two cards moved to another District',a=>[a.cards.v1,a.cards.v2,a.cards.v3].filter(c=>c.loc!=='d0').length===2]]},{picks:['Voter','Voter','d1','d1']})];

C['Cancel']=[
  t('target non-Progressive non-unit card loses abilities; both players draw and may skip discarding',{me:{deck:['Voter']},opp:{deck:['Voter']},d0:['Cancel'],d1:[{c:'Fast Food',o:'opp'}]},[ACT()],
    {card:{'Fast Food':{sil:true}},d:{'me.hand':1,'opp.hand':1},eq:{'me.skipDiscard':true,'opp.skipDiscard':true}},{picks:['Fast Food']}),
  t('a non-Progressive unit is a legal target',{me:{deck:['Voter']},opp:{deck:['Voter']},d0:['Cancel',OV('ov')]},[ACT()],
    {card:{ov:{sil:true}},d:{'me.hand':1,'opp.hand':1},eq:{'me.skipDiscard':true,'opp.skipDiscard':true}},{picks:['ov']}),
  t('no legal target (only Progressive cards): nothing happens, no draws',{me:{deck:['Molotov Cocktail']},opp:{deck:['Molotov Cocktail']},d0:['Cancel'],d1:[{c:'Molotov Cocktail',o:'opp'}]},[ACT()],
    {d:{'me.hand':0,'opp.hand':0},eq:{'me.skipDiscard':false}},{note:'audit: still draws and skips discard when nothing was targeted'})];
C['Chinese Businesswoman']=[
  t('when put in discard (from hand): create a corporation',{me:{hand:['Chinese Businesswoman']}},[['discardHand','S']],{d:{'d1.corps':1}},{picks:['d1']}),
  t('when put in discard (by effect from play): create a corporation',{d0:['Chinese Businesswoman']},[['discardEffect','S']],{d:{'d2.corps':1}},{picks:['d2']})];
C['Clockwork Elves']=t('play top card of each player\'s deck under my control, and cards from my hand',{me:{deck:['Voter'],hand:['Protestor']},opp:{deck:['Rally']},d0:['Clockwork Elves']},[ACT()],
  {loc:{Voter:['d0','d1','d2'],Rally:['d0','d1','d2'],Protestor:['d0','d1','d2']},card:{Rally:{ctl:'me'}}},{picks:[]});
C['Coyote']=[
  t('discard-trigger abilities I control trigger an extra time',{me:{hand:['Proletariat']},d0:['Coyote',V('v')]},[['discardHand','Proletariat']],{card:{v:{votes:2}}},{picks:['v','v']}),
  ENT('Coyote')];
C['Crisis Actor']=[
  t('its controller (me) copies the Phase End of my Conspiracy here (Victim counted as one: not controlling -> I draw)',{me:{deck:['Voter']},d0:['Crisis Actor',{c:'Victim',fac:['Conspiracy']},OV('o',{atkMod:9})]},[ACT()],{d:{'me.hand':1}},{picks:['Victim']}),
  t("an opponent's Conspiracy: ITS controller copies it (I control here -> the opponent draws, I do not)",{me:{deck:['Voter']},opp:{deck:['Voter']},d0:['Crisis Actor',{c:'Victim',o:'opp',fac:['Conspiracy']},V('m',{atkMod:9})]},[ACT()],{d:{'opp.hand':1,'me.hand':0}},{picks:['Victim']}),
  t('copies ALL its Activates: Weather (Manipulate 3, draw a card) copied by its controller',{opp:{deck:['Voter','Voter','Voter']},d0:['Crisis Actor',{c:'Weather',o:'opp'}]},[ACT()],{d:{'opp.hand':1,'me.hand':0}},{picks:['Weather']}),
  t('the copied Activate does not use the card up (it can still be activated)',{opp:{deck:['Voter']},d0:['Crisis Actor',{c:'Weather',o:'opp'}]},[ACT()],{card:{Weather:{act:false}}},{picks:['Weather']})];
C['Dark Money']=t('target player gains $3 (choose myself; designer edit: was $2)',{d0:['Dark Money']},[ACT()],{d:{'me.money':3,'opp.money':0}},{picks:['me'],note:'audit: in 1v1 it auto-picks you without counting as targeting a player'});
C['DD']=[
  t('control: remove 1 vote from target card here, gain +2 votes',{d0:[{c:'DD',atkMod:1},OV('o',{votes:1})]},[ACT()],{card:{o:{votes:-1},S:{votes:2}}},{picks:['o']}),
  t('not controlling: nothing',{d0:['DD',OV('o',{votes:1,atkMod:5})]},[ACT()],{card:{o:{votes:0},S:{votes:0}}},{picks:['o']})];
C['Deepfake']=[
  t('Has all card types',{d0:['Deepfake']},[],{card:{S:{fac:'Fascist'}},check:[['has Progressive too',a=>a.cards.Deepfake.fac.includes('Progressive')&&a.cards.Deepfake.fac.includes('Child')]]}),
  t('a Parasite (itself) copies the Activate of a non-Parasite',{d0:['Deepfake','Fast Food']},[['grant','S','Deepfake']],{d:{'d0.corps':1},card:{'Fast Food':{act:false}}},{picks:['Fast Food']}),
  ENT('Deepfake')];
C['Dove']=[
  t('Activate: Move',{d0:['Dove']},[ACT()],{loc:{S:'d1'}},{picks:['d1']}),
  t('Progressives have Activate: target player draws a card (and it is their only Activate)',{me:{deck:['Voter']},opp:{deck:['Voter']},d0:['Dove',V('p',{fac:['Progressive']})]},[['grant','p','Dove']],{d:{'opp.hand':1},card:{p:{act:true}}},{picks:['opp']})];
C['Drain the Swamp']=[
  t('whenever a card is purged: gain +1 vote',{d0:['Drain the Swamp',OV('o')]},[['purge','o']],{card:{S:{votes:1}}}),
  ENT_ALWAYS('Drain the Swamp')];
C['Education Camp']=[
  t('a unit here that would gain atk gains votes instead (opponent\'s unit)',{d0:['Education Camp',OV('o'),{c:'Protestor',tag:'p'}]},[['act',0,'p']],{card:{p:{atk:0,votes:1}}}),
  t('bonus from another card (Viking) also becomes a vote, mine too',{me:{hand:['Voter']},d0:['Viking'],d1:['Education Camp']},[['play','Voter',1]],{card:{Voter:{atk:'=1',votes:'=1'}}}),
  t('District +Attack policy: the unit gets a vote',{me:{hand:['Voter']},policy:{d0:{}},d0:['Education Camp','Semi-Auto Assault Rifle']},[['aprobe','g',"const c=A.tags.Voter;removeCard(c);c.faceUp=true;G.districts[0].cards.push(c);gainAtk(c,1);return [atkOf(c),c.votes]"]],{probe:{g:[1,1]}}),
  t('popularity +1 Attack bonus becomes a vote',{me:{pop:0},d0:['Education Camp',V('v')]},[['addPop','me',-3]],{card:{v:{atk:0,votes:1}}},{picks:['v']}),
  t('All Natural Test doubling becomes votes, once',{d0:['Education Camp',V('v')],d1:['All Natural Test']},[['phase','Activate'],['phase','Activate']],{card:{v:{atk:'=1',votes:'=1'}}}),
  t('Panther: votes gained instead of atk give it no atk (no loop)',{d0:['Education Camp','Panther'],d1:['All Natural Test']},[['phase','Activate']],{card:{Panther:{atk:'=3',votes:'=3'}}}),
  t('votes stay and no more conversion after the Camp leaves; losses still apply',{d0:['Education Camp',{c:'Protestor',tag:'p'}]},[['act',0,'p'],['moveTo','Education Camp','discard'],['aprobe','n',"gainAtk(A.tags.p,1);return [atkOf(A.tags.p),A.tags.p.votes]"]],{probe:{n:[1,1]}},{subject:false}),
  t('a unit that already had bonus atk keeps it',{d0:['Education Camp',OV('o',{atkMod:2})]},[['phase','Activate']],{card:{o:{atk:'=3',votes:'=0'}}}),
  t('when put in discard: purge target card in a discard that costs $1 or less',{me:{hand:['Education Camp']},opp:{discard:['Voter']}},[['discardHand','S']],{loc:{Voter:'opp.purged'}},{picks:['Voter']})];
C['Ex CEO']=[
  t('enters District A: create 2 corporations',{me:{hand:['Ex CEO']}},[['play','S',0]],{d:{'d0.corps':2}}),
  t('enters District B: destroy a corporation, gain +2 votes',{me:{hand:['Ex CEO']},corps:{d1:[['opp',1]]}},[['play','S',1]],{d:{'d1.corps':-1},card:{S:{votes:2}}}),
  t('enters District C: purge target Parasite in play; my units gain 1 atk',{me:{hand:['Ex CEO']},d0:[V('m')],d2:[{c:'AI',o:'opp'}]},[['play','S',2]],{loc:{AI:'opp.purged'},card:{m:{atk:1}}},{picks:['AI']})];
C['Exorcist']=t('PE: play target card in any purge pile here',{me:{purged:['Voter']},opp:{purged:['Protestor']},d0:['Exorcist']},[['pe']],{loc:{Protestor:'d0'},card:{Protestor:{ctl:'me'}}},{picks:['Protestor']});
C['Fast Food']=t('create a corporation',{d0:['Fast Food']},[ACT()],{d:{'d0.corps':1},corps:{d0:['me']}});
C['Foreign Advisory']=t('when put in discard at Clean up with no President policy: gain 1 VP',{phase:'Clean up',me:{hand:['Foreign Advisory']}},[['discardHand','S']],{d:{'me.vp':1}});
C['AI OVERLORDS']=t('Parasites are Entrenched',{d0:['AI OVERLORDS'],d1:[{c:'AI',o:'opp',tag:'a'}]},[],{check:[['entrenched',()=>true]]});
C['Canvasser']=t('has 1 vote while not President',{president:'opp',d0:['Canvasser']},[],{card:{S:{votesOn:'=1'}}});
C['Feminist']=[
  t('pay 10 popularity: gain 1 VP (0 down to -10)',{d0:['Feminist']},[ACT()],{d:{'me.vp':1,'me.pop':-10}}),
  t('at -1 popularity it cannot pay',{me:{pop:-1},d0:['Feminist']},[ACT()],{d:{'me.vp':0,'me.pop':0}})];
C['Fentanyl']=t('once per turn when a card I target is targeted: may purge it',{president:'opp',d0:[OV('ov')],d1:['Fentanyl','Assassinate']},[['act',0,'Assassinate']],{loc:{ov:'opp.purged'}},{picks:['ov','Yes']});
C['Fish Ins']=[
  t('when put in discard: return it to my hand',{me:{hand:['Fish Ins']}},[['discardHand','S']],{loc:{S:'me.hand'}}),
  t('Activate: control this District: draw',{me:{deck:['Voter']},d0:['Fish Ins']},[ACT()],{d:{'me.hand':1}}),
  t('Activate: not controlling: no draw',{me:{deck:['Voter']},d0:['Fish Ins',OV('o',{atkMod:5})]},[ACT()],{d:{'me.hand':0}})];
C['Florida Man']=[
  t('when put in discard from a card effect: play it',{me:{hand:['Florida Man']}},[['discardEffect','S']],{loc:{S:['d0','d1','d2']}}),
  t('when purged: play it',{me:{hand:['Florida Man']}},[['moveTo','S','purge']],{loc:{S:['d0','d1','d2']}}),
  t('NOT when discarded from hand at Clean up (not a card effect)',{phase:'Clean up',me:{hand:['Florida Man']}},[['discardHand','S']],{loc:{S:'me.discard'}},{note:'audit: also triggers when discarded from hand at clean up'})];
C['Foreign AIds']=[
  t('atk equals cards in my discard',{me:{discard:['Voter','Voter','Rally']},d0:['Foreign AIds']},[],{card:{S:{atk:'=3'}}}),
  t('when put in discard: target player plays an AI',{me:{hand:['Foreign AIds']}},[['discardHand','S']],{check:[['opponent plays an AI',a=>/^d/.test(a.cards['new:AI']?.loc)&&a.cards['new:AI'].ctl==='opp']]},{picks:['opp','d1']})];
C['FOX']=[
  t('up to two other target Fascist units gain +1 atk',{d0:['FOX',V('f1',{fac:['Fascist']}),V('f2',{fac:['Fascist']})]},[ACT()],{card:{f1:{atk:1},f2:{atk:1}}},{picks:['f1','f2']}),
  t('two targets must be different units',{d0:['FOX',V('f1',{fac:['Fascist']}),V('f2',{fac:['Fascist']})]},[ACT()],{card:{f1:{atk:1}}},{picks:['f1','f1'],note:'audit: can pick the same Fascist twice for +2'})];
C['Freedom Fighter']=[
  t('kill target unit the President controls',{president:'opp',d0:['Freedom Fighter',OV('o'),V('m')]},[ACT()],{loc:{o:'opp.discard',m:'d0'}},{picks:['Kill target unit','o']}),
  t('destroy target corporation the President controls',{president:'opp',corps:{d1:[['opp',1],['me',1]]},d0:['Freedom Fighter']},[ACT()],{d:{'d1.corps':-1},corps:{d1:['me']}},{picks:['Destroy target corporation']})];

C['Gay Frogs']=[
  t('reduce atk of all units in target District by 1, may purge itself to activate again',{d0:['Gay Frogs'],d1:[OV('o',{atkMod:3})]},[ACT()],{card:{o:{atk:-2}},loc:{S:'me.purged'}},{picks:['d1','Yes','d1']}),
  t('declining the repeat keeps Gay Frogs',{d0:['Gay Frogs'],d1:[OV('o',{atkMod:3})]},[ACT()],{card:{o:{atk:-1}},loc:{S:'d0'}},{picks:['d1','No']})];
C['Ghostly Grifter']=[
  t('Has all card types',{d0:['Ghostly Grifter']},[],{check:[['all types',a=>['Progressive','Fascist','Conspiracy','Citizen'].every(f=>a.cards['Ghostly Grifter'].fac.includes(f))]]}),
  t('when put into your deck: Manipulate 1',{me:{hand:['Ghostly Grifter'],deck:['Voter']}},[['moveTo','S','top']],{check:[NP(/Manipulate/,1)]}),
  t('when purged: target unit gains +1 vote; then it is put into the owner discard (ruling 2026-12-21; reverses R6), so its discard trigger gains 2 popularity',{d0:['Ghostly Grifter',V('v')]},[['purge','S']],{card:{v:{votes:1}},loc:{S:'me.discard'},d:{'me.pop':2}},{picks:['v']}),
  t('when put in discard: gain 2 popularity',{me:{hand:['Ghostly Grifter']}},[['discardHand','S']],{d:{'me.pop':2}},{picks:['Voter']})];
C['Ghosts']=[
  t('if put in the discard: purge it instead',{d0:['Ghosts']},[['discardEffect','S']],{loc:{S:'me.purged'}}),
  t('Activate from purge pile: shuffle into deck, then purge target card with a vote',{me:{purged:['Ghosts'],deck:['Voter']},d0:[OV('o',{votes:1})]},[['zact','S']],{loc:{S:'me.deck',o:'opp.purged'}},{picks:['o']})];
C['GOD']=[
  ENT_ALWAYS('GOD'),
  t('Activate: play target card from any purge pile',{me:{purged:['Voter']},opp:{purged:['Protestor']},d0:['GOD']},[ACT()],{loc:{Protestor:['d0','d1','d2']},card:{Protestor:{ctl:'me'}}},{picks:['Protestor']}),
  t('can be Classified (targeted by Redact)',{d0:['GOD'],d1:['Redact']},[['act',0,'Redact']],{loc:{GOD:'me.classified'}},{picks:['GOD']}),
  t('can be Classified (top of deck classified by Round Earth)',{me:{deck:['GOD']},d0:['Round Earth']},[['act',0,'Round Earth']],{loc:{GOD:'me.classified'}})];
C['Hawk']=[
  t('Activate: remove 1 vote from a card here',{d0:['Hawk',OV('o',{votes:2})]},[ACT(0)],{card:{o:{votes:-1}}},{picks:['o']}),
  t('Activate: Move',{d0:['Hawk']},[ACT(1)],{loc:{S:'d1'}},{picks:['d1']}),
  ENT('Hawk')];
C['HOA']=[
  t('not controlling this District: purge a card I control in play or discard',{me:{discard:['Protestor']},d0:['HOA',OV('o',{atkMod:5})]},[ACT()],{loc:{Protestor:'me.purged'}},{picks:['Protestor']}),
  t('controlling this District: still purges (designer edit 2026-12-17: no control condition; differs from printed text)',{me:{discard:['Protestor']},d0:['HOA']},[ACT()],{loc:{Protestor:'me.purged'}},{picks:['Protestor']})];
C['Hollow Earth']=t('classify the top 2 cards of my deck',{me:{deck:['Voter','Protestor','Rally']},d0:['Hollow Earth']},[ACT()],{d:{'me.classified':2,'me.deck':-2},loc:{Voter:'me.classified',Protestor:'me.classified'}});
C['Houthi Pirates']=t('when put in discard: may buy a card from the shop, then draw a card',{me:{money:2,hand:['Houthi Pirates'],deck:['Voter']},shop:['Fast Food']},[['discardHand','S']],{d:{'me.money':-1,'me.hand':'=1'},check:[['Fast Food bought from the shop',a=>a.shop.length===0]]},{picks:['Yes','Fast Food']});
C['Hyperstition']=t('target a card in the shop/discard/purge; players wager popularity; highest plays the card',{me:{pop:5},opp:{pop:2,discard:['Voter']},d0:['Hyperstition']},[ACT()],
  {check:[['someone played the targeted card',a=>/^d/.test(a.cards.Voter.loc)]]},{manual:true,picks:['Voter']});
C['ICE']=[
  t('Activate: move target non-Citizen unit',{d0:['ICE',{c:'Pride Boys',tag:'o',o:'opp'}]},[ACT()],{loc:{o:'d1'}},{picks:['o','d1']}),
  t('Activate: if it is a Citizen, kill it instead',{d0:['ICE',OV('o')]},[ACT()],{loc:{o:'opp.discard'}},{picks:['o']}),
  t('PE: if I am President, classify this card',{president:'me',d0:['ICE']},[['pe']],{loc:{S:'me.classified'}}),
  t('PE: not President: stays',{president:'opp',d0:['ICE']},[['pe']],{loc:{S:'d0'}})];
C['Illuminati Initiate']=[
  t('exactly 3 units here: +1 vote and classify top card',{me:{deck:['Voter']},d0:['Illuminati Initiate',V('a'),V('b')]},[ACT()],{card:{S:{votes:1}},d:{'me.classified':1}}),
  t('not exactly 3 units: nothing',{me:{deck:['Voter']},d0:['Illuminati Initiate',V('a')]},[ACT()],{card:{S:{votes:0}},d:{'me.classified':0}})];
C['Info Radio Host']=[
  t('Activate: create a corporation; each player purges a Classified card they control',{me:{classified:['Voter']},opp:{classified:['Protestor']},d0:['Info Radio Host']},[ACT()],{d:{'d0.corps':1},loc:{Voter:'me.purged',Protestor:'opp.purged'}}),
  t('whenever a Classified card is played here: gain 1 atk',{me:{classified:['Voter']},d0:['Info Radio Host']},[['playClassified','Voter']],{card:{S:{atk:1}}},{picks:['d0']})];
C['Inside Trader']=[
  ENT_ALWAYS('Inside Trader'),
  t('whenever I buy a card: put it into my hand',{me:{money:1},d0:['Inside Trader']},[['buy','Fast Food']],{check:[['bought card in hand',a=>a.me.hand.length===1]]})];
C['Intern']=[
  t('when put in discard from hand: choose gain $1',{me:{hand:['Intern']}},[['discardHand','S']],{d:{'me.money':1}},{picks:['Gain']}),
  t('when purged: choose buy a card from the shop',{me:{money:1,hand:['Intern']},shop:['Fast Food']},[['moveTo','S','purge']],{d:{'me.money':-1}},{picks:['Buy','Fast Food']}),
  t('when put in discard by effect: choose refresh a card in the shop',{me:{hand:['Intern']},shop:['Fast Food'],shopDeck:['Adderall']},[['discardEffect','S']],{check:[['shop card refreshed',a=>a.shop.length===1&&a.shop[0]!=='Fast Food']]},{picks:['Refresh','Fast Food']})];
C['Internet Forum Consultant']=t('target two other units here: one gains +1 vote, other\'s controller draws and may skip discarding',{opp:{deck:['Voter']},d0:['Internet Forum Consultant',V('a'),OV('b')]},[ACT()],{card:{a:{votes:1}},d:{'opp.hand':1},eq:{'opp.skipDiscard':true}},{picks:['a','b']});
C['Israel']=[
  t('Activate: gain 2 votes',{d0:['Israel']},[ACT()],{card:{S:{votes:2}}}),
  t('whenever I activate a Conspiracy: Manipulate 2 (plus its own Manipulate 1)',{me:{deck:['Voter','Voter','Voter']},d0:['Israel','Shadow']},[['act',0,'Shadow']],{check:[NP(/Manipulate/,2)]})];
C['Lame Stream Media']=t('create a corporation; gain popularity equal to every corporation in play (all players, the new one included)',{corps:{d1:[['opp',2]],d2:[['me',3]]},d0:['Lame Stream Media']},[ACT()],
  {d:{'d0.corps':1,'me.pop':3}});
C['Lizard']=[
  ENT_ALWAYS('Lizard'),
  t('whenever I activate a Conspiracy: +1 vote',{me:{deck:['Voter']},d0:['Lizard','Shadow']},[['act',0,'Shadow']],{card:{Lizard:{votes:1}}}),
  t('activating a non-Conspiracy: no vote',{d0:['Lizard','Fast Food']},[['act',0,'Fast Food']],{card:{Lizard:{votes:0}}})];
C['M.E.T.A']=[
  t('Activate: create 2 corporations',{d0:['M.E.T.A']},[ACT(0)],{d:{'d0.corps':2}}),
  t('8 corporations are not enough to win',{corps:{d0:[['me',1],['me',1],['me',1]],d1:[['me',1],['me',1],['me',1]],d2:[['me',1],['me',1]]},d0:['M.E.T.A']},[ACT(1)],{eq:{over:false}}),
  t('9 corporations: win the game',{corps:{d0:[['me',1],['me',1],['me',1]],d1:[['me',1],['me',1],['me',1]],d2:[['me',1],['me',1],['me',1]]},d0:['M.E.T.A']},[ACT(1),['probe','w',"[G.over,G.winner]"]],{probe:{w:[true,0]}})];
C['Macro Plastics']=t('create a corporation in each District',{d0:['Macro Plastics']},[ACT()],{d:{'d0.corps':1,'d1.corps':1,'d2.corps':1}});
C['Mail in Voting']=t('has 10 votes',{d0:['Mail in Voting']},[],{card:{S:{votesOn:'=10'}}});
C['Masons']=[
  t('all 3 Districts have exactly 3 units (any owner counts): A manipulate 5, B corp, C classify 2',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a'),OV('b')],d1:[V('c'),OV('d'),V('e')],d2:[V('f'),V('g'),OV('h')]},[ACT()],{d:{'d0.corps':0,'d1.corps':1,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,1)]}),
  t('only A has exactly 3: only Manipulate 5 (no corp, nothing classified)',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a'),V('b')],d1:[V('c'),V('d')],d2:[V('f'),V('g'),V('h'),V('i')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,1)]}),
  t('only B has exactly 3: only a corporation, in B',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a')],d1:[V('c'),V('d'),V('e')],d2:[V('f')]},[ACT()],{d:{'d0.corps':0,'d1.corps':1,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('only C has exactly 3: only classify 2 (opponent unit counts)',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons'],d1:[V('c')],d2:[V('f'),OV('g'),V('h')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,0)]}),
  t('no District has exactly 3 (2 and 4 do not count): nothing happens',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a')],d1:[V('c'),V('d'),V('e'),V('x')],d2:[V('f')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('A and C have exactly 3, B does not: Manipulate 5 and classify 2, no corp',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a'),V('b')],d1:[V('c')],d2:[V('f'),V('g'),V('h')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,1)]}),
  t('Masons in A, exactly 3 units only in A: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('a'),OV('b')],d1:[V('s1')],d2:[V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,1)]}),
  t('Masons in A, exactly 3 units only in B: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('s0')],d1:[V('p1'),V('q1'),OV('r1')],d2:[V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':1,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('Masons in A, exactly 3 units only in C: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:['Masons',V('s0')],d1:[V('s1')],d2:[V('p2'),V('q2'),OV('r2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,0)]}),
  t('Masons in B, exactly 3 units only in A: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('p0'),V('q0'),OV('r0')],d1:['Masons',V('s1')],d2:[V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,1)]}),
  t('Masons in B, exactly 3 units only in B: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('s0')],d1:['Masons',V('a'),OV('b')],d2:[V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':1,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('Masons in B, exactly 3 units only in C: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('s0')],d1:['Masons',V('s1')],d2:[V('p2'),V('q2'),OV('r2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,0)]}),
  t('Masons in C, exactly 3 units only in A: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('p0'),V('q0'),OV('r0')],d1:[V('s1')],d2:['Masons',V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,1)]}),
  t('Masons in C, exactly 3 units only in B: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('s0')],d1:[V('p1'),V('q1'),OV('r1')],d2:['Masons',V('s2')]},[ACT()],{d:{'d0.corps':0,'d1.corps':1,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('Masons in C, exactly 3 units only in C: only that District effect',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('s0')],d1:[V('s1')],d2:['Masons',V('a'),OV('b')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,0)]}),
  t('Masons in B, no District has 3 (Masons own District has 2): nothing',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('a'),V('b'),V('c'),V('d')],d1:['Masons',V('e')],d2:[V('f')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('Masons in C, no District has 3 (Masons own District has 4): nothing',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('a'),V('b')],d1:[V('c')],d2:['Masons',V('f'),V('g'),V('h')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':0},check:[NP(/Manipulate/,0)]}),
  t('Masons in B with exactly 3 in A and C: manipulate 5 and classify 2, no corp',{me:{deck:['Voter','Voter','Voter','Voter','Voter','Voter','Voter']},d0:[V('a'),V('b'),V('c')],d1:['Masons'],d2:[V('f'),V('g'),V('h')]},[ACT()],{d:{'d0.corps':0,'d1.corps':0,'d2.corps':0,'me.classified':2},check:[NP(/Manipulate/,1)]})];
C['Master Debater']=[
  t('when killed: return to play with its votes + 1',{d0:[{c:'Master Debater',votes:2}]},[['kill','S']],{loc:{S:['d0','d1','d2']},card:{S:{votes:'=3'}}}),
  t('when purged: return to play with its votes + 1',{d0:[{c:'Master Debater',votes:2}]},[['purge','S']],{loc:{S:['d0','d1','d2']},card:{S:{votes:'=3'}}})];
C['Migrant Worker']=[
  t('Activate: draw a card',{me:{deck:['Voter']},d0:['Migrant Worker']},[ACT()],{d:{'me.hand':1}}),
  t('may play from discard into a District with a corporation',{me:{discard:['Migrant Worker']},corps:{d1:[['me',1]]}},[['zact','S']],{loc:{S:'d1'}},{picks:['d1']})];
C['MK Ultra']=[
  t('President: gain control of target unit until end of turn',{president:'me',d0:['MK Ultra',OV('o')]},[ACT()],{card:{o:{ctl:'me'}}},{picks:['o']}),
  t('not President: nothing',{president:'opp',d0:['MK Ultra',OV('o')]},[ACT()],{card:{o:{ctl:'opp'}}},{picks:['o']})];
C['Molotov Cocktail']=[
  t('kill the unit with the most attack here',{d0:['Molotov Cocktail',V('m',{atkMod:3}),OV('o')]},[ACT()],{loc:{m:'me.discard',o:'d0'}},{picks:['Kill the unit']}),
  t('Progressives played here gain +1 attack (Student Activist 2 -> 3); other types do not (Pride Boys stays 2)',{me:{hand:['Student Activist','Pride Boys']},d0:['Molotov Cocktail']},[['play','Student Activist',0],['play','Pride Boys',0]],{card:{'Student Activist':{atk:'=3'},'Pride Boys':{atk:'=2'}}}),
  t('Progressives played in another District do not',{me:{hand:['Student Activist']},d0:['Molotov Cocktail']},[['play','Student Activist',1]],{card:{'Student Activist':{atk:'=2'}}})];
C['Moon']=[
  t('Activate: Manipulate 1',{me:{deck:['Voter','Voter']},d0:['Moon']},[ACT()],{d:{'me.discard':1}},{picks:[{manip:{discard:[0]}}]}),
  t('Activate: play a card from my hand',{me:{hand:['Voter']},d0:['Moon']},[ACT(1)],{loc:{Voter:['d0','d1','d2']}}),
  ENT_ALWAYS('Moon')];
C['Music Cultists']=[
  t('Activate paying 5 popularity: target card in any zone loses all abilities',{me:{pop:6},d0:['Music Cultists',OV('x'),{c:'Fast Food',o:'opp'}]},[ACT()],{d:{'me.pop':-5},card:{'Fast Food':{sil:true}}},{picks:['Fast Food','Voter']}),
  ENT('Music Cultists')];

C['Old Enough to Vote']=[
  t('Has all card types',{d0:['Old Enough to Vote']},[],{check:[['all types',a=>['Progressive','Fascist','Citizen','Child'].every(f=>a.cards['Old Enough to Vote'].fac.includes(f))]]}),
  t('1 vote if I am not the President',{president:'opp',d0:['Old Enough to Vote']},[],{card:{S:{votesOn:'=1'}}}),
  t('0 votes if I am the President',{president:'me',d0:['Old Enough to Vote']},[],{card:{S:{votesOn:'=0'}}}),
  t('opponents must pay 3 popularity to target this unit',{president:'me',opp:{pop:5},d0:['Old Enough to Vote'],d1:[{c:'Assassinate',o:'opp'}]},[['act',0,'Assassinate',{by:'opp'}]],{d:{'opp.pop':-3}},{picks:['Old Enough to Vote']})];
C['Operative']=[
  t('Has 1 vote',{d0:['Operative']},[],{card:{S:{votesOn:'=1'}}}),
  t('Activate as President: Manipulate 2',{president:'me',me:{deck:['Voter','Voter','Voter']},d0:['Operative']},[ACT()],{d:{'me.discard':1},check:[NP(/Manipulate/,1)]},{picks:[{manip:{discard:[0]}}]}),
  t('Activate when not President: nothing',{president:'opp',me:{deck:['Voter','Voter','Voter']},d0:['Operative']},[ACT()],{d:{'me.discard':0},check:[NP(/Manipulate/,0)]})];
C['Operative Paperclip']=[
  t('enters District A: Manipulate 2',{me:{hand:['Operative Paperclip'],deck:['Voter','Voter','Voter']}},[['play','S',0]],{d:{'me.discard':1},check:[NP(/Manipulate/,1)]},{picks:[{manip:{discard:[0]}}]}),
  t('enters District B: gain 3 popularity',{me:{hand:['Operative Paperclip']}},[['play','S',1]],{d:{'me.pop':3}}),
  t('enters District C: purge a card from my discard',{me:{hand:['Operative Paperclip'],discard:['Voter']}},[['play','S',2]],{loc:{Voter:'me.purged'}})];
C['Panther']=[
  t('Has 2 votes and +1 atk per vote on it',{d0:['Panther']},[],{card:{S:{votesOn:'=2',atk:'=3'}}}),
  t('opponents cannot target it; playing it asks nothing',{me:{pop:5,hand:['Panther']},d1:[{c:'Assassinate',o:'opp'},V('v')]},[['play','S',0],['act',0,'Assassinate',{by:'opp'}]],{loc:{S:'d0'},check:[NP(/Panther:/,0)]},{picks:['v']}),
  ENT('Panther')];
C['Patriots']=t('when put in discard: target unit gains attack equal to this unit\'s attack (incl. bonuses)',{d0:[{c:'Patriots',atkMod:2},V('v')]},[['discardEffect','S']],{card:{v:{atk:4}}},{picks:['v'],note:'Patriots has +2 attack bonus here, printed 2; audit: uses printed attack'}); 
C['Phase End Police']=[
  t('you cannot overthrow elections',{d0:['Phase End Police']},[['probe','can','A.canOverthrow(me)']],{probe:{can:false}}),
  t('(control) without it you can overthrow',{d0:['Black Bloc']},[['probe','can','A.canOverthrow(me)']],{probe:{can:true}},{subject:false}),
  t('Activate as President: move target unit',{president:'me',d0:['Phase End Police',OV('o')]},[ACT()],{loc:{o:'d1'}},{picks:['o','d1']}),
  t('Activate when not President: nothing',{president:'opp',d0:['Phase End Police',OV('o')]},[ACT()],{loc:{o:'d0'}},{picks:['o','d1']})];
C['Plane 2-4']=[
  t('Activate: Move',{d0:['Plane 2-4']},[ACT(0)],{loc:{S:'d1'}},{picks:['d1']}),
  t('Activate: destroy target corporation; my units gain +1 atk',{corps:{d1:[['opp',1]]},d0:['Plane 2-4']},[ACT(1)],{d:{'d1.corps':-1},card:{S:{atk:1}}},{picks:['Destroy']}),
  t('Activate: kill a unit I control; my units gain +1 atk',{d0:['Plane 2-4',V('v'),V('w')]},[ACT(1)],{loc:{v:'me.discard'},card:{S:{atk:1},w:{atk:1}}},{picks:['Kill a unit','v']})];
C['Popstar']=[
  t('enters District A: Progressives here gain +1 vote',{me:{hand:['Popstar']},d0:[V('p',{fac:['Progressive']}),V('x')]},[['play','S',0]],{card:{p:{votes:1},x:{votes:0}}}),
  t('enters District B: gain 10 popularity',{me:{hand:['Popstar']}},[['play','S',1]],{d:{'me.pop':10}}),
  t('enters District C: draw 2 and may skip discarding',{me:{hand:['Popstar'],deck:['Voter','Voter','Voter']}},[['play','S',2]],{d:{'me.hand':1},eq:{'me.skipDiscard':true}})];
C['Post Birth Abortion']=[
  t('you may skip discarding next Clean up',{d0:['Post Birth Abortion']},[['probe','skip','A.skipsDiscard(me)']],{probe:{skip:true}}),
  t('Progressives have Activate: purge a card I control or in my discard to draw a card',{me:{discard:['Protestor'],deck:['Voter']},d0:['Post Birth Abortion',V('p',{fac:['Progressive']})]},[['grant','p','Post Birth Abortion']],{loc:{Protestor:'me.purged'},d:{'me.hand':1},card:{p:{act:true}}},{picks:['Protestor']})];
C['Pride Boys']=t('PE: kill target unit here with less attack',{d0:['Pride Boys',V('w'),OV('s',{atkMod:3})]},[['pe']],{loc:{w:'me.discard',s:'d0'}},{picks:['w']});
C['Proletariat']=t('when put in discard: target unit gains +1 vote',{me:{hand:['Proletariat']},d0:[V('v')]},[['discardHand','S']],{card:{v:{votes:1}}},{picks:['v']});
C['Protestor']=[
  t('Has 1 vote',{d0:['Protestor']},[],{card:{S:{votesOn:'=1'}}}),
  t('Activate: gain +1 atk',{d0:['Protestor']},[ACT()],{card:{S:{atk:1}}}),
  t('Entrenched if I am not President',{president:'opp',d0:['Protestor']},[],{card:{S:{ent:true}}}),
  t('not Entrenched when President',{president:'me',d0:['Protestor']},[],{card:{S:{ent:false}}})];
C['Proxy Pylon']=t('atk only counts toward other Districts',{d0:[{c:'Proxy Pylon',atkMod:3}]},[],{ctl:{d0:null,d1:'me',d2:'me'}});
C['Purity Tester']=[
  t('Has all card types',{d0:['Purity Tester']},[],{card:{S:{fac:'Progressive'}}}),
  t('Activate: all my cards in play share a type (Voter is a Citizen, Purity Tester has every type): +2 votes',{d0:['Purity Tester',V('v')]},[ACT()],{card:{S:{votes:2}}}),
  t('Activate: my cards share no common type (Citizen + Fascist): nothing',{d0:['Purity Tester',V('v'),{c:'Pride Boys'}]},[ACT()],{card:{S:{votes:0}}}),
  t('opponent cards do not count',{d0:['Purity Tester',V('v'),{c:'Pride Boys',o:'opp'}]},[ACT()],{card:{S:{votes:2}}})];
C['Q']=t('whenever a Conspiracy is activated here: target unit gains +2 atk',{me:{deck:['Voter']},d0:['Q','Shadow',V('v')]},[['act',0,'Shadow']],{card:{v:{atk:2}}},{picks:['Keep','v']});
C['Rally']=[
  t('Activate paying 3 popularity: play the top card of my deck',{me:{pop:5,deck:['Black Bloc']},d0:['Rally']},[ACT()],{d:{'me.pop':-3},loc:{'Black Bloc':['d0','d1','d2']}}),
];
C['Real Fake News']=t('each opponent loses 4 popularity; Manipulate 2',{me:{deck:['Voter','Voter']},opp:{pop:2},d0:['Real Fake News']},[ACT()],{d:{'opp.pop':-4,'me.pop':0},check:[NP(/Manipulate/,1)]});
C['Macro Plastics Holding Red-40']=t('create a corporation in any district; units there lose atk equal to corporations in that District',{d0:['Macro Plastics Holding Red-40'],d1:[OV('o',{atkMod:3})]},[ACT()],{d:{'d1.corps':1},card:{o:{atk:-1}}},{picks:['d1']});
C['Redact']=[
  t('classify target card in play',{d0:['Redact',OV('o')]},[ACT()],{loc:{o:'opp.classified'}},{picks:['o']}),
  t('cannot target itself ("another" card): alone in play, nothing is classified',{d0:['Redact']},[ACT()],{loc:{S:'d0'},d:{'me.classified':0}},{picks:['Redact']})];
C['Resentment']=[
  t('if an opponent would kill another player\'s unit: kill target unit they control instead',{d0:[V('m')],d1:[{c:'Assassinate',o:'opp'},{c:'Resentment'},OV('o')]},[['act',0,'Assassinate',{by:'opp'}]],{loc:{m:'d0',o:'opp.discard'}},{picks:['m','o']}),
];
C['Round Earth']=[ENT_ALWAYS('Round Earth'),t('classify the top card of my deck',{me:{deck:['Voter','Protestor']},d0:['Round Earth']},[ACT()],{loc:{Voter:'me.classified'}})];
C['Russian Bot FARM']=[ENT_ALWAYS('Russian Bot FARM'),t('target player plays an AI',{d0:['Russian Bot FARM']},[ACT()],{check:[['opponent plays an AI',a=>/^d/.test(a.cards['new:AI']?.loc)&&a.cards['new:AI'].ctl==='opp']]},{picks:['opp','d1']})];
C['Rust Belt Worker']=[
  t('purge a card from hand to gain $2',{me:{hand:['Voter']},d0:['Rust Belt Worker']},[ACT()],{d:{'me.money':2,'me.purged':1,'me.hand':-1}},{picks:['Voter']}),
  t('or purge a card I control in play to gain $2',{d0:['Rust Belt Worker',V('m')]},[ACT()],{d:{'me.money':2,'me.purged':1},loc:{m:'me.purged'}},{picks:['m']}),
  t('an opponent card is not a legal choice: the only card I control is itself, and the purge is required',{d0:['Rust Belt Worker',OV('o')]},[ACT()],{d:{'me.money':2,'me.purged':1},loc:{o:'d0',S:'me.purged'}},{picks:['S']})];
C['Satan']=[ENT('Satan'),t('stays one extra turn, then leaves',{me:{hand:['Satan']}},[['play','S',0],['cleanup']],{loc:{S:'d0'}}),t('gone at the second Clean up',{me:{hand:['Satan']}},[['play','S',0],['cleanup'],['cleanup']],{loc:{S:'me.discard'}}),t('whenever a card is activated here its controller draws',{me:{deck:['Voter']},opp:{deck:['Voter']},d0:['Satan',{c:'Fast Food',o:'opp'}]},[['act',0,'Fast Food',{by:'opp'}]],{d:{'opp.hand':1,'me.hand':0}})];
C['Seeing Stone']=[
  t('Activate: create a corporation',{d0:['Seeing Stone']},[ACT()],{d:{'d0.corps':1}}),
  t('may look at Classified cards and top of decks (seeHidden)',{d0:['Seeing Stone']},[['probe','see','A.sees(me.idx)']],{probe:{see:true}})];

C['Self Insert']=[
  t('Has all card types',{d0:['Self Insert']},[],{check:[['all types',a=>['Progressive','Fascist','Citizen'].every(f=>a.cards['Self Insert'].fac.includes(f))]]}),
  t('Activate: return all other cards in play to their controllers\' hands',{d0:['Self Insert',V('m'),OV('o')],d1:['Fast Food']},[ACT()],{loc:{m:'me.hand',o:'opp.hand','Fast Food':'me.hand','Self Insert':'d0'}}),
  t('Phase End: lose 3 popularity',{d0:['Self Insert']},[['pe']],{d:{'me.pop':-3}},{picks:['Self Insert']})];
C['Semi-Auto Assault Rifle']=[
  t('control this District: kill target unit',{d0:['Semi-Auto Assault Rifle',V('m',{atkMod:2}),OV('o')]},[ACT()],{loc:{o:'opp.discard'}},{picks:['o']}),
  t('not controlling: no kill',{d0:['Semi-Auto Assault Rifle',V('m'),OV('o',{atkMod:2})]},[ACT()],{loc:{o:'d0',m:'d0'}}),
  t('Fascists played here gain +1 attack (Pride Boys 2 -> 3); other types do not (Student Activist stays 2)',{me:{hand:['Pride Boys','Student Activist']},d0:['Semi-Auto Assault Rifle']},[['play','Pride Boys',0],['play','Student Activist',0]],{card:{'Pride Boys':{atk:'=3'},'Student Activist':{atk:'=2'}}}),
  t('Fascists played in another District do not',{me:{hand:['Pride Boys']},d0:['Semi-Auto Assault Rifle']},[['play','Pride Boys',1]],{card:{'Pride Boys':{atk:'=2'}}})];
C['Shadow']=t('Manipulate 1',{me:{deck:['Voter','Rally']},d0:['Shadow']},[ACT()],{loc:{Voter:'me.discard'}},{picks:[{manip:{discard:[0]}}]});
C['Silence']=[
  t('target card in play loses all abilities until end of turn; purge Silence',{d0:['Silence',{c:'Fast Food',o:'opp'}]},[ACT()],{card:{'Fast Food':{sil:true}},loc:{Silence:'me.purged'}},{picks:['Fast Food']}),
  t('hand cards are no longer valid targets (face down)',{opp:{hand:['Fast Food']},d0:['Silence']},[ACT()],{card:{'Fast Food':{sil:false}}},{picks:['Fast Food']}),
  t('an opponent discard card (face up) can be silenced',{opp:{discard:['Fast Food']},d0:['Silence']},[ACT()],{card:{'Fast Food':{sil:true}}},{picks:['Fast Food']})];
C['Space Laser']=[
  t('Move and Classify, on two cards',{d0:['Space Laser',OV('o'),OV('p')]},[ACT()],{loc:{o:'d1',p:'opp.classified'}},{picks:['Move','o','d1','Classify','p']}),
  t('Classify and top of deck',{opp:{deck:['Rally']},d0:['Space Laser',OV('o'),OV('p')]},[ACT()],{loc:{o:'opp.classified',p:'opp.deck'},eq:{'opp.deck.0':'p'}},{picks:['Classify','o','Top of','p']}),
  t('cannot target itself',{d0:['Space Laser']},[ACT()],{loc:{S:'d0'}},{picks:['Move']})];
C['State-Assigned Body']=[
  t('Has all card types',{d0:['State-Assigned Body']},[],{check:[['all types',a=>['Progressive','Fascist','Child'].every(f=>a.cards['State-Assigned Body'].fac.includes(f))]]}),
  t('Activate: play the top card of my deck',{me:{deck:['Voter','Rally']},d0:['State-Assigned Body']},[ACT()],{loc:{Voter:['d0','d1','d2']},d:{'me.deck':-1}})];
C['Student Activist']=t('Progressives have Activate: gain 2 popularity (their only Activate)',{d0:['Student Activist',V('p',{fac:['Progressive']})]},[['grant','p','Student Activist']],{d:{'me.pop':2},card:{p:{act:true}}});
C['Subversive Socialist']=[
  t('pop 3: 1 vote, printed attack',{me:{pop:3},d0:['Subversive Socialist']},[],{card:{S:{votesOn:'=1',atk:'=2'}}}),
  t('pop -2: no vote, attack 4',{me:{pop:-2},d0:['Subversive Socialist']},[],{card:{S:{votesOn:'=0',atk:'=4'}}}),
  t('pop 0: 1 vote and attack 4',{me:{pop:0},d0:['Subversive Socialist']},[],{card:{S:{votesOn:'=1',atk:'=4'}}})];
C['Confederate Statue']=[
  t('PE: no enemy units here: gain 1 VP',{d0:['Confederate Statue']},[['pe']],{d:{'me.vp':1}}),
  t('PE: enemy unit here: no VP',{d0:['Confederate Statue',OV('o')]},[['pe']],{d:{'me.vp':0}}),
  t('PE: the VP reaches the target: wins right away',{vpWin:12,me:{vp:11},d0:['Confederate Statue']},[['pe'],['probe','w',"[G.over,G.winner]"]],{d:{'me.vp':1},probe:{w:[true,0]}}),
  t('PE: below the target: the game goes on',{vpWin:12,me:{vp:10},d0:['Confederate Statue']},[['pe']],{d:{'me.vp':1},eq:{over:false}}),
  t('PE: both reach the target: the President\'s card goes first and wins, the other gains nothing',{president:'opp',vpWin:12,me:{vp:11},opp:{vp:11},d0:['Confederate Statue'],d1:['opp:Confederate Statue']},[['pe'],['probe','w',"[G.over,G.winner]"]],{d:{'me.vp':0,'opp.vp':1},probe:{w:[true,1]}}),
  ENT('Confederate Statue',1)];
C['Synthetic Flock']=[
  t('enters District A: gain $1',{me:{hand:['Synthetic Flock']}},[['play','S',0]],{d:{'me.money':1}}),
  t('enters District B: gain 1 atk',{me:{hand:['Synthetic Flock']}},[['play','S',1]],{card:{S:{atk:'=1'}}}),
  t('enters District C: gain 2 popularity',{me:{hand:['Synthetic Flock']}},[['play','S',2]],{d:{'me.pop':2}}),
  t('Activate: Move',{d0:['Synthetic Flock']},[ACT()],{loc:{S:'d1'}},{picks:['d1']}),
  t('Entrenched if an opponent gained VP this turn',{d0:['Synthetic Flock']},[['set','opp.vp',1]],{card:{S:{ent:true}}}),
  t('not Entrenched otherwise',{d0:['Synthetic Flock']},[],{card:{S:{ent:false}}})];
C['T.A.R.O.T. W.I.T.C.H.']=[
  t('name a card, reveal top: if it is the named card, play it',{me:{deck:['Voter']},d0:['T.A.R.O.T. W.I.T.C.H.']},[ACT()],{loc:{Voter:['d0','d1','d2']}},{picks:['Voter','d0','Yes']}),
  t('wrong guess: not played',{me:{deck:['Rally']},d0:['T.A.R.O.T. W.I.T.C.H.']},[ACT()],{loc:{Rally:'me.deck'}},{picks:['Voter','No']}),
  t('may Activate a second time',{me:{deck:['Rally']},d0:['T.A.R.O.T. W.I.T.C.H.']},[ACT()],{card:{S:{act:false}}},{picks:['Voter','Yes']})];
C['Tech Bro']=t('create a corporation; play an AI',{d0:['Tech Bro']},[ACT()],{d:{'d0.corps':1},check:[['AI mine in play',a=>/^d/.test(a.cards['new:AI']?.loc)&&a.cards['new:AI'].ctl==='me']]});
C['Terrorist']=t('when put in discard from hand: destroy target corporation and target unit',{me:{hand:['Terrorist']},corps:{d1:[['opp',1]]},d0:[OV('o')]},[['discardHand','S']],{d:{'d1.corps':-1},loc:{o:'opp.discard'}},{picks:['o']});
C['Think Tank']=[
  t('is the chosen type; Activate: +1 vote per card of chosen type I control here',{d0:['Think Tank',{c:'Pride Boys',tag:'f1'},{c:'Pride Boys',tag:'f2'},V('v')]},[ACT()],{card:{S:{votes:3,fac:'Fascist'}}},{picks:['Fascist','Fascist'],note:'Think Tank itself counts as the chosen type'})];
C['To the Moon']=t('whenever I gain $ from a card effect: gain 2 more (designer edit: Dark Money now $3)',{d0:['To the Moon','Dark Money']},[['act',0,'Dark Money']],{d:{'me.money':5}},{picks:['me']});
C['Trading Card Scalper']=[
  t('if possible all targets must target this card',{president:'me',d0:['Trading Card Scalper',V('m')],d1:[{c:'Assassinate',o:'opp'}],shopDeck:['Fast Food']},[['act',0,'Assassinate',{by:'opp'}]],{loc:{S:'me.discard',m:'d0'}},{picks:['m']}),
  t('when put in discard: play one of the face-up shop cards (R18); its slot stays empty until the end-of-turn refill, like a purchase',{me:{hand:['Trading Card Scalper']},shop:['Voter','Fast Food']},[['discardEffect','S']],{d:{shop:-1},check:[['chosen shop card played',a=>/^d/.test(a.cards['new:Fast Food']?.loc)&&!a.shop.includes('Fast Food')&&a.shop.length===1]]},{picks:['Fast Food']}),
  ENT('Trading Card Scalper')];
C['Transition']=[
  t('play a unit from the opponent\'s discard under my control, no kill; it gains a type of my choice',{opp:{discard:['Protestor']},d0:['Transition',OV('o')]},[ACT()],{loc:{o:'d0',Protestor:['d0','d1','d2']},card:{Protestor:{fac:'Fascist',ctl:'me'}}},{picks:['Protestor','Fascist','d0']}),
  t('the played unit is mine: killed, it goes to MY discard',{opp:{discard:['Protestor']},d0:['Transition']},[ACT(),['kill','Protestor']],{loc:{Protestor:'me.discard'}},{picks:['Protestor','Fascist','d0']}),
  t('a unit from my own discard can be played too',{me:{discard:['Protestor']},d0:['Transition']},[ACT()],{loc:{Protestor:['d0','d1','d2']},card:{Protestor:{fac:'Citizen',ctl:'me'}}},{picks:['Protestor','Citizen','d0']})];
C['TV Ad']=[
  t('2 votes above +5 popularity',{me:{pop:6},d0:['TV Ad']},[],{card:{S:{votesOn:'=2'}}}),
  t('2 votes below -5 popularity',{me:{pop:-6},d0:['TV Ad']},[],{card:{S:{votesOn:'=2'}}}),
  t('no votes at +5',{me:{pop:5},d0:['TV Ad']},[],{card:{S:{votesOn:'=0'}}})];
C['UFC Announcer']=[
  t('Activate: control a Conspiracy here: create a corporation',{d0:['UFC Announcer','Shadow']},[ACT()],{d:{'d0.corps':1}}),
  t('Activate: no Conspiracy here: nothing',{d0:['UFC Announcer']},[ACT()],{d:{'d0.corps':0}}),
  t('whenever a Classified card is played here: gain 1 atk',{me:{classified:['Voter']},d0:['UFC Announcer']},[['playClassified','Voter']],{card:{S:{atk:1}}},{picks:['d0']})];
C['Q']=[
  ENT('Q'),
  t('stays one extra turn',{me:{hand:['Q']}},[['play','S',0],['cleanup']],{loc:{S:'d0'}}),
  t('gone at the second Clean up',{me:{hand:['Q']}},[['play','S',0],['cleanup'],['cleanup']],{loc:{S:'me.discard'}})];
C['Unalive Vest']=[
  t('purge my unit, then kill 2 other units here',{d0:['Unalive Vest',V('m'),OV('o'),OV('p')]},[ACT()],{loc:{m:'me.purged',o:'opp.discard',p:'opp.discard'}},{picks:['Purge','m','o','p']}),
  t('kill my unit, then kill 2 other units here, never the same one twice and never a third',{d0:['Unalive Vest',V('m'),OV('o'),OV('p'),OV('q')]},[ACT()],{loc:{m:'me.discard',o:'opp.discard',p:'opp.discard',q:'d0'}},{picks:['Kill','m','o','p','q']}),
  t('purge my unit here, then kill 1 other unit here',{d0:['Unalive Vest',V('m'),OV('o')]},[ACT()],{loc:{m:'me.purged',o:'opp.discard'}},{picks:['Purge','m','o']}),
  t('kill my unit here, then kill 1 other unit here',{d0:['Unalive Vest',V('m'),OV('o')]},[ACT()],{loc:{m:'me.discard',o:'opp.discard'}},{picks:['Kill','m','o']})];
C['Unhoused']=[ENT_ALWAYS('Unhoused'),t('while Entrenched can\'t leave play',{d0:['Unhoused']},[['kill','S']],{loc:{S:'d0'}})];
const CC="G.players[0].corpChoice||false";
C['Union Worker']=[
  t('2 Citizens here (Union Worker + Voter): corporations give a resource of my choice until end of turn',{d0:['Union Worker',V('v')]},[ACT(),['probe','cc',CC]],{probe:{cc:true}}),
  t('only 1 Citizen here: nothing',{d0:['Union Worker']},[ACT(),['probe','cc',CC]],{probe:{cc:false}}),
  t('a corporation activation then asks which resource it gives (here: no policy, would give nothing)',{corps:{d0:[['me',1]]},d0:['Union Worker',V('v')]},[ACT(),['aprobe','y',"await sellYield(G.players[0],G.districts[0],1,true);return G.players[0].money"]],{probe:{y:1},check:[NP(/what does the corporation/,1)]}),
  t('without Union Worker no question is asked',{corps:{d0:[['me',1]]},d0:[V('v')]},[['aprobe','y',"await sellYield(G.players[0],G.districts[0],1,true);return G.players[0].money"]],{check:[NP(/what does the corporation/,0)]},{subject:false})];
C['Vaccination Station']=t('create a corporation; until end of turn units cannot be targeted',{d0:['Vaccination Station',V('m')],d1:[{c:'Assassinate',o:'opp'}]},[ACT(),['act',0,'Assassinate',{by:'opp'}]],{d:{'d0.corps':1},loc:{m:'d0'}},{picks:['m']});
C['Vampiric Recycler']=t('whenever I purge or kill a card: target unit gains +1 atk',{d0:['Vampiric Recycler',OV('o'),V('v')]},[['kill','o']],{card:{v:{atk:1}}},{picks:['v']});
C['Victim']=[
  t('No Activate ability (designer edit 2026-12-17: "Activate: lose the game" removed; differs from printed text)',{d0:['Victim']},[ACT()],{eq:{over:false}}),
  t('PE: not controlling: draw and may skip discarding',{me:{deck:['Voter']},d0:['Victim',OV('o',{atkMod:5})]},[['pe']],{d:{'me.hand':1},eq:{'me.skipDiscard':true}}),
  t('PE: controlling: nothing',{me:{deck:['Voter']},d0:['Victim']},[['pe']],{d:{'me.hand':0}}),
  ENT('Victim')];
C['Victim Blamer']=[
  t('Has all card types',{d0:['Victim Blamer']},[],{check:[['all types',a=>['Progressive','Fascist','Citizen'].every(f=>a.cards['Victim Blamer'].fac.includes(f))]]}),
  t('whenever a card is targeted: gain 1 popularity',{d0:['Victim Blamer',OV('o')],d1:['Assassinate']},[['act',0,'Assassinate']],{d:{'me.pop':1}},{picks:['o']})];
C['Viking']=[
  t('playing a unit in another District: it gains +1 atk',{me:{hand:['Voter']},d0:['Viking']},[['play','Voter',1]],{card:{Voter:{atk:'=2'}}}),
  t('playing in the same District: no bonus',{me:{hand:['Voter']},d0:['Viking']},[['play','Voter',0]],{card:{Voter:{atk:'=1'}}})];
C['Voter']=t('has 1 vote',{d0:['Voter']},[],{card:{S:{votesOn:'=1'}}});
C['Voter Fraud']=[
  t('control this District: remove 1 vote from target card, gain +1 vote',{d0:['Voter Fraud',V('m',{atkMod:2}),OV('o',{votes:2})]},[ACT()],{card:{o:{votes:-1},S:{votes:1}}},{picks:['o']}),
  t('not controlling: nothing',{d0:['Voter Fraud',OV('o',{votes:2,atkMod:4})]},[ACT()],{card:{o:{votes:0},S:{votes:0}}},{picks:['o']})];
C['Voter ID']=t('removes ALL votes here (not in other Districts); each player purges a card from hand',{me:{hand:['Protestor']},opp:{hand:['Rally']},d0:['Voter ID',V('m',{votes:3})],d1:[OV('o',{votes:3})]},[ACT()],
  {loc:{Protestor:'me.purged',Rally:'opp.purged'},check:[['all votes here removed, other District untouched',(a,b)=>a.cards.m.votesOn===0&&a.cards.o.votesOn===b.cards.o.votesOn]]},{picks:['Protestor','Rally']});
C['Weather']=t('Manipulate 3, then draw a card',{me:{deck:['Voter','Voter','Voter']},d0:['Weather']},[ACT()],{d:{'me.hand':1},check:[NP(/Manipulate/,1)]});
C['Weed']=[
  t('other Progressives have Entrench 1',{me:{hand:[{c:'Voter',fac:['Progressive']}]},d0:['Weed']},[['play','Voter',1]],{card:{Voter:{ent:true,entX:'=1'},Weed:{entX:'=0'}}})];
C['Wiki Leaks']=t('play any number of cards from my hand',{me:{hand:['Voter','Protestor']},d0:['Wiki Leaks']},[ACT()],{loc:{Voter:['d0','d1','d2'],Protestor:['d0','d1','d2']}});
C['Mafia for Hire']=[
  t('Activate $1: negative popularity: kill target unit',{me:{money:1,pop:-1},d0:['Mafia for Hire',OV('o')]},[ACT()],{d:{'me.money':-1},loc:{o:'opp.discard'}},{picks:['o']}),
  t('Activate $1: non-negative popularity: create a corporation',{me:{money:1,pop:1},d0:['Mafia for Hire',OV('o')]},[ACT()],{d:{'me.money':-1,'d0.corps':1},loc:{o:'d0'}},{picks:['o']})];
C['Private Island Manager']=t('Activate $1, may activate multiple times: targets lose abilities',{me:{money:2},opp:{hand:['Fast Food','Fast Food']},d0:['Private Island Manager']},[ACT(),ACT()],{d:{'me.money':-2},card:{'Fast Food':{sil:true},'Fast Food#2':{sil:true}}},{picks:['Fast Food','Fast Food#2']});
C['Monkey Chimera']=t('Activate $1 (multiple times): gain +2 atk each',{me:{money:2},d0:['Monkey Chimera']},[ACT(),ACT()],{d:{'me.money':-2},card:{S:{atk:4}}});
C['Lobbyist']=t('Activate $1 (multiple times): gain +1 vote each',{me:{money:2},d0:['Lobbyist']},[ACT(),ACT()],{d:{'me.money':-2},card:{S:{votes:2}}});
C['Cartel']=[
  t('Activate: play all units in my discard',{me:{discard:['Voter','Protestor','Black Bloc','Redact']},d0:['Cartel']},[ACT()],{loc:{Voter:['d0','d1','d2'],Protestor:['d0','d1','d2'],'Black Bloc':['d0','d1','d2'],Redact:'me.discard'}}),
  t('any number: play one, then None keeps the rest in my discard',{me:{discard:['Voter','Protestor']},d0:['Cartel']},[ACT()],{loc:{Voter:['d0','d1','d2'],Protestor:'me.discard'}},{picks:['Voter','d1','None']}),
  t('any number: None plays nothing',{me:{discard:['Voter','Protestor']},d0:['Cartel']},[ACT()],{loc:{Voter:'me.discard',Protestor:'me.discard'}},{picks:['None']})];
C['Black Squares Matter']=[
  t('Activate: Entrench',{d0:['Black Squares Matter']},[ACT()],{card:{S:{ent:true}}}),
  t('while Entrenched: card targeting my card loses abilities; purge this card',{president:'opp',d0:[{c:'Black Squares Matter',entX:2},V('m')],d1:[{c:'Assassinate',o:'opp'}]},[['act',0,'Assassinate',{by:'opp'}]],{card:{Assassinate:{sil:true}},loc:{S:'me.purged',m:'d0'}},{picks:['m']}),
  t('while Entrenched: card targeting Black Squares Matter itself also triggers',{president:'opp',d0:[{c:'Black Squares Matter',entX:2}],d1:[{c:'Silence',o:'opp'}]},[['act',0,'Silence',{by:'opp'}]],{card:{Silence:{sil:true}},loc:{S:'me.purged'}},{picks:['Black Squares Matter']})];
C['Chemtrails']=t('move target unit I control and target unit another player controls',{d0:['Chemtrails',V('m'),OV('o')]},[ACT()],{loc:{m:'d1',o:'d2'}},{picks:['m','d1','o','d2']});
// Deep State: its scenarios are in fixes-b.cjs
C['Deep State']=[];
C['UFO']=[
  t('Activate: take control of target unit here and add it to my hand',{d0:['UFO',OV('o')]},[ACT()],{loc:{o:'me.hand'}},{picks:['o']})];
C['Pump and Dump']=[
  t('gain $1 for each popularity, then purge this card',{me:{pop:5},d0:['Pump and Dump']},[ACT()],{d:{'me.money':5},loc:{S:'me.purged'}}),
  t('negative popularity: no money, still purged',{me:{pop:-3},d0:['Pump and Dump']},[ACT()],{d:{'me.money':0},loc:{S:'me.purged'}})];
C['Resentment']=[].concat(C['Resentment'],[t('Buy: purge a card I control (in play/hand/discard)',{me:{money:2,hand:['Voter']}},[['buy','Resentment']],{loc:{Voter:'me.purged'}},{picks:['Voter'],subject:false})]);

// Owner ruling: cards that merely count as Foreigner (has all card types) do NOT go to the discard when bought (only printed Foreigners do).
C['Ghostly Grifter']=[].concat(C['Ghostly Grifter']||[],[t('Buy: all-types card goes on top of deck, not discard',{me:{money:9}},[['buy','Ghostly Grifter']],{loc:{bought:'me.deck'}},{subject:false})]);
// Cards whose own 'When put in Discard' trigger legitimately fires when bought into the discard are not given the generic buy check.
const NOGEN=['Foreign AIds','Education Camp','Fish Ins','Houthi Pirates','Florida Man'];
// Buy box: Foreigner cards go to the discard pile when bought (rule-wide), everything else on top of the deck.
['Cartel','UFO','Alien','Asylum Seeker','Bat','Russian Bot','Chinese Businesswoman','Coyote','Education Camp','Ex CEO','Fentanyl','Fish Ins','Florida Man','Foreign AIds','GOD','Houthi Pirates','Israel','Migrant Worker','Plane 2-4','Russian Bot FARM','Satan','Terrorist','Trading Card Scalper','Unalive Vest','Unhoused'].forEach(n=>{
  if(!C[n])C[n]=[];if(!Array.isArray(C[n]))C[n]=C[n].manualOnly?C[n]:[C[n]];
  if(Array.isArray(C[n])&&!NOGEN.includes(n))C[n].push(t('Buy: put in discard',{me:{money:9}},[['buy',n]],{loc:{bought:'me.discard'}},{subject:false}));
});

// ---- 2026-12-20 new cards (Prophecy, Wall Street Wolf, Luigi, Paranoia, Insurance CEO) ----
C['Prophecy']=[
  t('exactly 3 units here: gain 1 VP',{d0:['Prophecy',V('u1'),V('u2'),V('u3')]},[ACT()],{d:{'me.vp':1,'opp.vp':0},eq:{over:false}}),
  t('units of every player count towards the 3',{d0:['Prophecy',V('u1'),OV('o1'),OV('o2')]},[ACT()],{d:{'me.vp':1,'opp.vp':0}}),
  t('the VP reaches the target: wins right away',{vpWin:12,me:{vp:11},d0:['Prophecy',V('u1'),V('u2'),V('u3')]},[ACT(),['probe','w',"[G.over,G.winner]"]],{d:{'me.vp':1},probe:{w:[true,0]}}),
  t('below the target: the game goes on',{vpWin:12,me:{vp:10},d0:['Prophecy',V('u1'),V('u2'),V('u3')]},[ACT()],{d:{'me.vp':1},eq:{over:false}}),
  t('not exactly 3 units: nothing (2 units)',{d0:['Prophecy',V('u1'),V('u2')]},[ACT()],{d:{'me.vp':0}}),
  t('not exactly 3 units: nothing (4 units)',{d0:['Prophecy',V('u1'),V('u2'),V('u3'),V('u4')]},[ACT()],{d:{'me.vp':0}})];
C['Wall Street Wolf']=[
  t("Phase End: steal a corporation here (an opponent's)",{corps:{d0:[['opp',1]]},d0:['Wall Street Wolf']},[['pe']],{corps:{d0:['me']}}),
  t("Phase End: only here (an opponent's corporation in another District stays)",{corps:{d1:[['opp',1]]},d0:['Wall Street Wolf']},[['pe']],{corps:{d1:['opp'],d0:[]}}),
  t('Phase End: my own corporation is not stolen (nothing to steal)',{corps:{d0:[['me',1]]},d0:['Wall Street Wolf']},[['pe']],{corps:{d0:['me']}})];
C['Luigi']=[
  t('Has all card types',{d0:['Luigi']},[],{card:{S:{fac:'Progressive'}}}),
  t('Whenever an opponent creates a corporation: kill target unit they control',{d0:['Luigi',{c:'Fast Food',o:'opp'},OV('o')]},[['act',0,'Fast Food',{by:'opp'}]],{loc:{o:'opp.discard'}},{picks:['d0','o']}),
  t('...only units they control (my own unit is safe)',{d0:['Luigi',V('m'),{c:'Fast Food',o:'opp'},OV('o')]},[['act',0,'Fast Food',{by:'opp'}]],{loc:{m:'d0'}},{picks:['d0','o']}),
  t('I create a corporation myself: no kill',{d0:['Luigi',{c:'Fast Food'},OV('o')]},[['act',0,'Fast Food']],{loc:{o:'d0'}})];
C['Paranoia']=[
  t('Whenever an opponent plays a Classified card: I may Classify a different card in play',{opp:{classified:['Protestor']},d0:['Paranoia',V('m')]},[['playClassified','Protestor']],{loc:{m:'me.classified'}},{picks:['d0','Yes','m']}),
  t('...it must be a different card than the one played',{opp:{classified:['Protestor']},d0:['Paranoia']},[['playClassified','Protestor']],{loc:{Protestor:['d0','d1','d2']}},{picks:['d0','Yes']}),
  t('I play my own Classified card: no response',{me:{classified:['Protestor']},d0:['Paranoia',V('m')]},[['playClassified','Protestor']],{loc:{m:'d0'}},{picks:['d0']}),
  t('Buy: purge a card I control (banner Purge 1)',{me:{money:3,hand:['Voter']}},[['buy','Paranoia']],{loc:{Voter:'me.purged'}},{picks:['Voter'],subject:false})];
C['Insurance CEO']=[
  ENT_ALWAYS('Insurance CEO'),
  t('When this enters a District: create a corporation',{me:{hand:['Insurance CEO']}},[['play','S',0]],{d:{'d0.corps':1}}),
  t('Whenever a unit is killed: target player draws a card',{me:{deck:['Voter']},d0:['Insurance CEO',OV('o')]},[['kill','o']],{d:{'me.hand':1}},{picks:['me']}),
  t('Whenever a card is purged: target player (the opponent) draws a card',{opp:{deck:['Voter']},d0:['Insurance CEO',OV('o')]},[['purge','o']],{d:{'opp.hand':1,'me.hand':0}},{picks:['opp']}),
  t('Whenever a corporation is destroyed: target player draws a card',{me:{deck:['Voter']},corps:{d1:[['opp',1]]},d0:['Insurance CEO','Plane 2-4']},[['act',1,'Plane 2-4']],{d:{'me.hand':1,'d1.corps':-1}},{picks:['Destroy','me']})];

// Designer rulings of 2026-12-20 (R1..R20): one or more cases per ruling, in rulings.cjs
Object.assign(C,require('./rulings.cjs')({t,V,OV,ACT,NP,ENT}));
