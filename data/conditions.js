// EXPRESSIONS: pure data. Every amount ("n") and condition ("if") in a rule is an expression; engine.js (cx/num/cond) evaluates them.
//   number | {v:'path'} | {count:{owner,where,kind,faction,notFaction,notSelf,corps,zone,sum}} | {cmp:[a,op,b]} | {eq:[a,b]} | {and:[..]} | {or:[..]} | {not:e}
//   | {rank:'me.vp',is:'lowest'|'highest',ties:true} | {fac:'Citizen',of:'last'|'this'}      (any value object may add: atLeast, atMost, mul, div, add)
//   paths ({v:..}): me.money/pop/vp/net/vpGained/idx/handN/hasTop (you have a card on top of your deck; reshuffles your discard pile first if the deck is empty)/controlled/president/wouldOverthrow/canOverthrow/overthrew, opp.vp/vpGained (sum), oppMax.pop,
//   game.round/president/districts/presPolicy, ev.amount, here.ctl, this.votes/atk/acts/entrenched/leftAtk/printedAtk/prev.votes/prev.atk/prev.since, last.name/prev.votes, val, did, var:<name>.
//   count: owner me|opp|any; where any|here|hereOnly|there; kind card|unit; faction/notFaction may be 'var:<name>'; corps true = cards and corporations, 'only' = corporations;
//   zone play|hand|deck|discard|purge|classified (your own piles); sum:'val' adds up corporation sizes.
// The OLD spellings stay valid everywhere as aliases: condition names (COND_ALIASES), amount names (NUM_ALIASES) and 'count:what:cmp:n:faction' strings (COUNT_ALIASES).
const {COND_ALIASES,COND_PREFIX,COUNT_ALIASES,COUNT_CMP,NUM_ALIASES}=(()=>{
const cm=(a,op,b)=>({cmp:[a,op,b]});
const V=p=>({v:p});
const CT=(o)=>({count:o});
const CTRL_HERE={eq:[V('here.ctl'),V('me.idx')]};
const COND_ALIASES={
  '':{label:'Always',e:null},
  did:{label:'If the step before worked',e:V('did')},
  overthrowing:{label:'You would overthrow the election (control all 3 Districts, and nothing stops you)',e:V('me.wouldOverthrow')},
  notOverthrowing:{label:'You would not overthrow the election',e:{not:V('me.wouldOverthrow')}},
  canOverthrow:{label:'You are allowed to overthrow elections',e:V('me.canOverthrow')},
  overthrew:{label:'You overthrew the election this turn',e:V('me.overthrew')},
  lastIsNamed:{label:'That card is the named card',e:{eq:[V('last.name'),V('var:named')]}},
  controlHere:{label:'You control this District',e:CTRL_HERE},
  notControlHere:{label:"You don't control this District",e:{not:CTRL_HERE}},
  oppControlsHere:{label:'An opponent controls this District',e:{and:[cm(V('here.ctl'),'>=',0),{not:CTRL_HERE}]}},
  president:{label:'You are President',e:{eq:[V('game.president'),V('me.idx')]}},
  notPresident:{label:'You are not President',e:{not:{eq:[V('game.president'),V('me.idx')]}}},
  units3Here:{label:'Exactly 3 units here',e:cm(CT({where:'hereOnly',kind:'unit'}),'=',3)},
  noEnemyHere:{label:'No enemy units here',e:cm(CT({where:'hereOnly',kind:'unit',owner:'opp'}),'=',0)},
  selfEnt:{label:'This card is Entrenched',e:V('this.entrenched')},
  corps9:{label:'You have 9 corporations',e:cm(CT({corps:'only',owner:'me'}),'>=',9)},
  noPresPolicy:{label:'The President did not enact a policy this turn',e:{not:V('game.presPolicy')}},
  popNeg:{label:'Your popularity is negative',e:cm(V('me.pop'),'<',0)},
  popNonNeg:{label:'Your popularity is 0 or more',e:cm(V('me.pop'),'>=',0)},
  popNonPos:{label:'Your popularity is 0 or less',e:cm(V('me.pop'),'<=',0)},
  popExtreme5:{label:'Your popularity is below -5 or above +5',e:{or:[cm(V('me.pop'),'<',-5),cm(V('me.pop'),'>',5)]}},
  controlOtherFascist:{label:'You control another Fascist in play',e:cm(CT({owner:'me',faction:'Fascist',notSelf:true}),'>=',1)},
  controlConspiracyHere:{label:'You control another Conspiracy here',e:cm(CT({where:'hereOnly',owner:'me',faction:'Conspiracy',notSelf:true,corps:true}),'>=',1)},
  oppGainedVP:{label:'An opponent gained VP this turn',e:cm(V('opp.vpGained'),'>',0)},
  youGainedVP:{label:'You gained VP this turn',e:cm(V('me.vpGained'),'>',0)},
  moneyLt3:{label:'You have less than $3',e:cm(V('me.money'),'<',3)},
  moneyGt3:{label:'You have more than $3',e:cm(V('me.money'),'>',3)},
  moneyGt4:{label:'You have more than $4',e:cm(V('me.money'),'>',4)},
  controlHereNow:{label:"You control this card's District",e:CTRL_HERE},
  money3:{label:'You have $3 or more',e:cm(V('me.money'),'>=',3)},
  handEmpty:{label:'Your hand is empty',e:cm(V('me.handN'),'=',0)},
  leastVP:{label:'You have the least VP (or tied)',e:{rank:'me.vp',is:'lowest',ties:true}},
  mostVP:{label:'You have the most VP (or tied)',e:{rank:'me.vp',is:'highest',ties:true}},
  controlAll:{label:'You control every District',e:cm(V('me.controlled'),'=',V('game.districts'))},
  controlNone:{label:'You control no Districts',e:cm(V('me.controlled'),'=',0)},
  corpHere:{label:'There is a corporation here',e:cm(CT({where:'hereOnly',corps:'only'}),'>',0)},
  myCorpHere:{label:'You control a corporation here',e:cm(CT({where:'hereOnly',corps:'only',owner:'me'}),'>',0)},
  units3PlusHere:{label:'3 or more units here',e:cm(CT({where:'hereOnly',kind:'unit'}),'>=',3)},
  aloneHere:{label:'This is your only card here',e:cm(CT({where:'hereOnly',owner:'me'}),'=',1)},
  oppMorePop:{label:'An opponent has more popularity than you',e:cm(V('oppMax.pop'),'>',V('me.pop'))},
  round3:{label:'It is turn 3 or later',e:cm(V('game.round'),'>=',3)},
  sharesType:{label:'All your cards in play share at least 1 card type',e:V('me.sharesType')}
};
// Faction of "that card": 'lastFac:X' / 'lastNotFac:X' are patterns, not names.
const COND_PREFIX={lastFac:{label:f=>`That card is ${f}`,e:f=>({fac:f,of:'last'})},lastNotFac:{label:f=>`That card is not ${f}`,e:f=>({not:{fac:f,of:'last'}})}};
// 'count:WHAT:cmp:n:faction' strings: WHAT -> expression (the faction string goes into 'faction', or into 'notFaction' when facAs says so).
const COUNT_ALIASES={
  cardsHere:{label:'Cards here',e:CT({where:'here'})},myCardsHere:{label:'Your cards here',e:CT({where:'here',owner:'me'})},oppCardsHere:{label:"Opponents' cards here",e:CT({where:'here',owner:'opp'})},
  unitsHere:{label:'Units here',e:CT({where:'here',kind:'unit'})},myUnitsHere:{label:'Your units here',e:CT({where:'here',kind:'unit',owner:'me'})},oppUnitsHere:{label:"Opponents' units here",e:CT({where:'here',kind:'unit',owner:'opp'})},
  allCards:{label:'Cards in play',e:CT({})},myCards:{label:'Your cards in play',e:CT({owner:'me'})},oppCards:{label:"Opponents' cards in play",e:CT({owner:'opp'})},
  allUnits:{label:'Units in play',e:CT({kind:'unit'})},myUnits:{label:'Your units in play',e:CT({kind:'unit',owner:'me'})},oppUnits:{label:"Opponents' units in play",e:CT({kind:'unit',owner:'opp'})},
  corpsHere:{label:'Corporations here',e:CT({where:'here',corps:'only'})},myCorpsHere:{label:'Your corporations here',e:CT({where:'here',corps:'only',owner:'me'})},
  myCorps:{label:'Your corporations',e:CT({corps:'only',owner:'me'})},allCorps:{label:'Corporations in play',e:CT({corps:'only'})},
  myCardsCorpsHere:{label:'Your cards and corporations here',e:CT({where:'here',corps:true,owner:'me'})},
  myCardsNot:{label:'Your cards in play NOT of the faction',e:CT({owner:'me'}),facAs:'notFaction'},
  cardsThere:{label:'Cards in that District (chosen in an earlier step)',e:CT({where:'there'})},unitsThere:{label:'Units in that District',e:CT({where:'there',kind:'unit'})},corpsThere:{label:'Corporations in that District',e:CT({where:'there',corps:'only'})},
  hand:{label:'Cards in your hand',e:CT({zone:'hand',owner:'me'})},deck:{label:'Cards in your deck',e:CT({zone:'deck',owner:'me'})},discard:{label:'Cards in your discard',e:CT({zone:'discard',owner:'me'})},purge:{label:'Cards in your purge pile',e:CT({zone:'purge',owner:'me'})},classified:{label:'Your Classified cards',e:CT({zone:'classified',owner:'me'})},
  money:{label:'Your $',e:V('me.money')},pop:{label:'Your popularity',e:V('me.pop')},vp:{label:'Your VP',e:V('me.vp')},
  votesThis:{label:'Votes on this card',e:V('this.votes')},actsThis:{label:'Times this card was activated this turn',e:V('this.acts')},atkThis:{label:"This card's Attack",e:V('this.atk')},controlled:{label:'Districts you control',e:V('me.controlled')},
  prevVotes:{label:'Votes this card had when it last left play',e:V('this.prev.votes')},prevAtk:{label:'Attack this card had when it last left play',e:V('this.prev.atk')},prevRound:{label:'Turns since this card last left play (99 = never)',e:V('this.prev.since')},
  president:{label:'You are President (1 or 0)',e:{eq:[V('game.president'),V('me.idx')]}}
};
const COUNT_CMP={'>=':'at least','<=':'at most','=':'exactly','>':'more than','<':'less than'};
// Named amounts ("n":'oppVP3').
const NUM_ALIASES={
  evAmount:{label:'The amount in the event (votes gained)',e:V('ev.amount')},
  prevVotes:{label:'Votes this card had when it last left play',e:V('this.prev.votes')},
  prevAtk:{label:'Attack this card had when it last left play',e:V('this.prev.atk')},
  lastPrevVotes:{label:'Votes that card had when it last left play',e:V('last.prev.votes')},
  oppVP3:{label:'1 per 3 VP your opponents have',e:{v:'opp.vp',div:3}},
  lastAtk:{label:'Attack of the card purged in the step before',e:V('val')},
  popGained3:{label:'1 per 3 popularity gained this turn',e:{v:'me.net',atLeast:0,div:3}},
  leftAtk:{label:'Attack this card had when it left play (printed Attack if it was never in play)',e:V('this.leftAtk')},
  printedAtk:{label:"This card's printed Attack",e:V('this.printedAtk')},
  popHalf:{label:'1 per 2 popularity you have',e:{v:'me.pop',atLeast:0,div:2}}
};
return {COND_ALIASES,COND_PREFIX,COUNT_ALIASES,COUNT_CMP,NUM_ALIASES};
})();
