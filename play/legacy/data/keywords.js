// LAYER 2 of 3 (1: PRIM in engine.js = the only code that changes the game; 3: card/policy rules in data/rules.js and data/policies.js).
// A keyword is a named macro of primitive steps, in the form  name:{label, params:[[field,editorType,label]..], steps:[{a:<primitive>, ...}]}.
//   '$name' in a step is replaced by that parameter of the step that uses the keyword (omitted if it is not set);
//   {when:'$name'} keeps a step only if the parameter is set; the category comes from the first primitive step; hidden:true = not in the editor menu.
// Rules (data/rules.js, the card editor, saved custom rules) may use keywords or primitives interchangeably.
// To add a keyword: one line in KEYWORDS under its category (same field order: label, params, steps). Use a primitive's own parameter names (tgt, n, who, to, as ...).
// ACTION_ALIASES keeps every action name that ever existed working (saved custom rules use them): name -> {to, map?, set?}.
const KP={n:['n','num','Amount'],who:['who','who','Who'],tgt:['tgt','tgt','Target']};
const KEYWORDS={
  // resources
  money:{label:'Gain $',params:[KP.n,KP.who],steps:[{a:'gain',res:'money',n:'$n',who:'$who'}]},
  pop:{label:'Gain popularity (negative = lose)',params:[KP.n,KP.who],steps:[{a:'gain',res:'pop',n:'$n',who:'$who'}]},
  vp:{label:'Gain VP',params:[KP.n],steps:[{a:'gain',res:'vp',n:'$n'}]},
  holdVotes:{label:'Gain votes (placed on your cards in play)',params:[KP.n],steps:[{a:'gain',res:'votes',n:'$n'}]},
  stealMoney:{label:'Take $ from a player',params:[KP.n,KP.who],steps:[{a:'gain',res:'money',give:'me',n:'$n',who:'$who'}]},
  stealPop:{label:'Take popularity from a player',params:[KP.n,KP.who],steps:[{a:'gain',res:'pop',give:'me',n:'$n',who:'$who'}]},
  // stats
  votes:{label:'Gain votes',params:[KP.n,['on','onVote','On'],KP.tgt,['faction','faction','Only faction']],steps:[{a:'modify',stat:'votes',n:'$n',on:'$on',tgt:'$tgt',faction:'$faction'}]},
  atk:{label:'Gain Attack (negative = lose)',params:[KP.n,['on','onAtk','On'],KP.tgt,['faction','faction','Only faction']],steps:[{a:'modify',stat:'atk',n:'$n',on:'$on',tgt:'$tgt',faction:'$faction'}]},
  removeVote:{label:'Remove votes from target card',params:[KP.n,KP.tgt,['each','check','Each player does it with a card of their own (if they have one)'],['all','check','Remove all votes from every card here (no target)']],steps:[{a:'modify',stat:'votes',remove:true,n:'$n',tgt:'$tgt',each:'$each',all:'$all'}]},
  moveVotes:{label:'Move votes from target card to this card',params:[KP.n,KP.tgt],steps:[{a:'modify',stat:'votes',moveTo:'self',n:'$n',tgt:'$tgt'}]},
  entrench:{label:'Target card is Entrenched for X turns',params:[KP.tgt,KP.n],steps:[{a:'modify',stat:'entX',n:'$n',tgt:'$tgt'}]},
  growCorp:{label:'Grow one of your corporations by 1',params:[],steps:[{a:'modify',stat:'corp',n:1}]},
  // status
  silence:{label:'Target card loses all abilities and Entrenched until end of turn (keeps its votes and extra Attack)',params:[KP.tgt],steps:[{a:'setStatus',status:'silenced',tgt:'$tgt'}]},
  untap:{label:'Target card can be activated again this turn',params:[KP.tgt],steps:[{a:'setStatus',status:'activated',tgt:'$tgt'}]},
  unentrench:{label:'Target card loses Entrenched',params:[KP.tgt],steps:[{a:'setStatus',status:'entrenched',tgt:'$tgt'}]},
  skipDiscard:{label:'May skip discarding next clean up (player status)',params:[KP.who],steps:[{a:'setStatus',status:'skipDiscard',who:'$who'}]},
  corpChoice:{label:'Until end of turn, the player chooses what resource each of their corporations gives (player status)',params:[KP.who],steps:[{a:'setStatus',status:'corpChoice',who:'$who'}]},
  cant:{label:"Target card gets a Can't",params:[KP.tgt,['cant','cantSel',"Can't"],['dur','dur','How long']],steps:[{a:'setStatus',status:'cant',tgt:'$tgt',cant:'$cant',dur:'$dur'}]},
  gainFaction:{label:'Target card gains a faction type',params:[KP.tgt,['gfac','gfac','Faction'],['dur','dur','How long']],steps:[{a:'setStatus',status:'faction',tgt:'$tgt',gfac:'$gfac',dur:'$dur'}]},
  noTargetUnits:{label:"Until end of turn, units can't be targeted",params:[],steps:[{a:'setStatus',status:'noTargetUnits'}]},
  // zones: kill = from play to discard, purge = to purge, draw = deck to hand ...
  kill:{label:'Kill target unit (put a unit in play into its discard)',params:[KP.tgt],steps:[{a:'moveZone',tgt:'$tgt',to:'discard'}]},
  purge:{label:'Purge target card',params:[KP.tgt],steps:[{a:'moveZone',tgt:'$tgt',to:'purge'}]},
  purgeSelf:{label:'Purge this card',params:[],steps:[{a:'moveZone',tgt:'self',to:'purge'}],hidden:true},
  toZone:{label:'Put target card into a zone',params:[KP.tgt,['zone','zone','Zone'],['each','check','Each player does it with a card of their own (if they have one)'],['force','check','Must choose a card if able (no None)']],steps:[{a:'moveZone',tgt:'$tgt',to:'$zone',ctl:'$to',each:'$each',force:'$force'}]},
  move:{label:'Move target card to another District',params:[KP.tgt],steps:[{a:'moveZone',tgt:'$tgt',to:'district'}]},
  multiMove:{label:'Move several target cards and/or corporations (pick them all, then move each)',params:[['n','num','How many']],steps:[{a:'moveZone',to:'district',multi:true,n:'$n'}]},
  shuffleIn:{label:"Shuffle target card (any zone) into its controller's deck",params:[KP.tgt,['addAI','check','Also shuffle a new token card into that deck']],steps:[{a:'moveZone',tgt:'$tgt',to:'deck',what:"is shuffled into its controller's deck",ctl:'controller',noPre:true},{when:'$addAI',a:'createCard',to:'deck',who:'lastOwner',if:'did'}]},
  search:{label:'Search your deck and/or discard: pick cards and put them into a zone',params:[KP.tgt,['n','num','How many (99 = any number)'],['min','num','At least (needed for "if you do")'],['zone','zone','Put them into']],steps:[{a:'moveZone',search:true,tgt:'$tgt',n:'$n',min:'$min',to:'$zone'}]},
  massZone:{label:'Area effect: all matching cards go to a zone (no targeting)',params:[['tgt','mass','Which cards'],['pickD','check','Only in a District you choose'],['zone','zone','Zone']],steps:[{a:'moveZone',mass:true,tgt:'$tgt',pickD:'$pickD',to:'$zone',ctl:'$to'}]},
  killEach:{label:'Kill one unit of each player',params:[],steps:[{a:'moveZone',eachOwner:true,tgt:{kind:'unit',where:'any',owner:'any'},to:'discard',what:"is killed (%q's unit)"}]},
  killAll:{label:'Kill all units in a District you choose',params:[],steps:[{a:'moveZone',mass:true,pickD:true,askD:'kill all units in which District?',tgt:{kind:'unit',where:'any',owner:'any'},to:'discard'}]},
  killStrongest:{label:'Kill the unit with the most Attack here',params:[],steps:[{a:'moveZone',tgt:{kind:'unit',where:'here',owner:'any',strongest:true,auto:true,quiet:true},to:'discard',what:'is killed'}]},
  draw:{label:'Draw cards',params:[KP.n,KP.who],steps:[{a:'moveZone',from:'top',to:'hand',n:'$n',who:'$who'}]},
  purgeTop:{label:'Purge the top cards of your deck',params:[KP.n],steps:[{a:'moveZone',from:'top',to:'purge',n:'$n'}]},
  classifyTop:{label:'Classify the top cards of your deck',params:[KP.n],steps:[{a:'moveZone',from:'top',to:'classified',n:'$n'}]},
  discardTop:{label:'Discard the top cards of a deck',params:[KP.n,KP.who],steps:[{a:'moveZone',from:'top',to:'discard',n:'$n',who:'$who'}]},
  deckToDiscard:{label:"Put a player's whole deck into their discard",params:[KP.who],steps:[{a:'moveZone',from:'deck',to:'discard',who:'$who'}]},
  shuffleDeck:{label:'Shuffle discard into deck',params:[KP.who],steps:[{a:'moveZone',from:'discard',to:'deck',who:'$who'}]},
  purgeHand:{label:'Purge cards from your hand',params:[KP.n],steps:[{a:'moveZone',from:'hand',to:'purge',n:'$n'}]},
  discardHand:{label:'Discard cards from your hand',params:[KP.n],steps:[{a:'moveZone',from:'hand',to:'discard',n:'$n'}]},
  discardRandom:{label:'Discard random cards from hand',params:[KP.n,KP.who],steps:[{a:'moveZone',from:'hand',to:'discard',random:true,n:'$n',who:'$who'}]},
  shopPile:{label:'Put cards from a shop pile ($1, $2 or $3+) into your discard',params:[KP.n,['cost','shopCost','Pile']],steps:[{a:'moveZone',from:'shop',to:'discard',pile:'$cost',n:'$n'}]},
  playShopTop:{label:'Play the top card of a shop deck you choose (under your control)',params:[],steps:[{a:'moveZone',from:'shop',to:'play',pile:'choose'}]},
  // play (primitive) and its older spellings
  playSelf:{label:'Play this card into a District',params:[],steps:[{a:'play',tgt:'self',where:'choose'}],hidden:true},
  playFromHand:{label:'Play cards from your hand (99 = any number)',params:[KP.n],steps:[{a:'play',tgt:{kind:'card',where:'any',owner:'me',zones:['hand']},n:'$n',where:'choose'}],hidden:true},
  // create
  playAI:{label:'Play a token card (an AI): it activates',params:[KP.who],steps:[{a:'createCard',to:'play',who:'$who',n:'$n'}]},
  copyCard:{label:'Create a copy of target card in your discard',params:[KP.tgt],steps:[{a:'target',tgt:'$tgt',what:'is copied',silent:true},{a:'createCard',copy:'last',to:'discard',who:'me',if:'did'}]},
  corp:{label:'Create corporations',params:[KP.n,['where','whereCorp','Where']],steps:[{a:'createCorp',n:'$n',where:'$where'}]},
  // info
  nameCard:{label:'Name a card (type a guess in a text box; later steps can check it)',params:[],steps:[{a:'choose',what:'cardName'}]},
  revealTop:{label:'Reveal the top card of your deck (later steps can use "That card")',params:[],steps:[{a:'target',tgt:{kind:'card',where:'any',owner:'me',zones:['top'],quiet:true,auto:true},quiet:true,silent:true},{a:'reveal',tgt:'last',if:'did'}]},
  pickDistrict:{label:'Choose a District (later steps can use "that District")',params:[],steps:[{a:'choose',what:'district'}]},
  // flow
  trigAct:{label:"Activate target card's Activate ability",params:[KP.tgt,['reuse','check','Even if it was already activated this turn'],['copy','check','Copy it: you control the effect and the card stays unused'],['byOwner','check',"The card's controller copies it (they pay, choose and gain)"],['all','check','Copy all its Activate abilities, not just one']],steps:[{a:'activate',which:'activate',tgt:'$tgt',reuse:'$reuse',copy:'$copy',byOwner:'$byOwner',all:'$all'}]},
  trigPE:{label:"Trigger target card's Phase End abilities",params:[KP.tgt,['reuse','check','Even if they already triggered this turn'],['copy','check',"Copy it: you control the effect, with this card's District as \"here\""],['byOwner','check',"The card's controller copies it (they pay, choose and gain; its own District is \"here\")"]],steps:[{a:'activate',which:'phaseEnd',tgt:'$tgt',reuse:'$reuse',copy:'$copy',byOwner:'$byOwner'}]},
  forEachDistrict:{label:'For each District: do these steps there ("here" = that District)',params:[],steps:[{a:'forEach',over:'districts',do:'$do'}]},
  inThatD:{label:'Do these steps in that District (chosen in an earlier step; "here" = there)',params:[],steps:[{a:'inDistrict',do:'$do'}]},
  againByPurge:{label:'You may purge this card to repeat the ability',params:[],steps:[{a:'repeat'}]}
};
// Every action name that ever existed -> keyword or primitive (+ parameter renames / presets). Saved custom rules use these names.
const ACTION_ALIASES={
  target:{to:'target'},money:{to:'money'},pop:{to:'pop'},draw:{to:'draw'},votes:{to:'votes'},atk:{to:'atk'},manipulate:{to:'manipulate'},corp:{to:'corp'},playAI:{to:'playAI'},
  kill:{to:'kill'},killEach:{to:'killEach'},killAll:{to:'killAll'},killStrongest:{to:'killStrongest'},purge:{to:'purge'},play:{to:'play'},purgeSelf:{to:'purgeSelf'},
  purgeTop:{to:'purgeTop'},purgeHand:{to:'purgeHand'},discardHand:{to:'discardHand'},toZone:{to:'toZone'},move:{to:'move'},gainFaction:{to:'gainFaction'},cant:{to:'cant'},silence:{to:'silence'},
  removeVote:{to:'removeVote'},classifyTop:{to:'classifyTop'},deckToDiscard:{to:'deckToDiscard'},playTop:{to:'play',set:{where:'choose'}},playFromHand:{to:'playFromHand'},playSelf:{to:'playSelf'},
  buy:{to:'buy'},refresh:{to:'refresh'},trigAct:{to:'trigAct'},trigPE:{to:'trigPE'},control:{to:'control'},destroyCorp:{to:'destroyCorp'},moveCorp:{to:'moveCorp'},multiMove:{to:'multiMove'},
  skipDiscard:{to:'skipDiscard'},stealCorp:{to:'stealCorp'},corpChoice:{to:'corpChoice'},entrench:{to:'entrench'},unentrench:{to:'unentrench'},discardTop:{to:'discardTop'},shuffleDeck:{to:'shuffleDeck'},discardRandom:{to:'discardRandom'},
  stealMoney:{to:'stealMoney'},stealPop:{to:'stealPop'},moveVotes:{to:'moveVotes'},growCorp:{to:'growCorp'},holdVotes:{to:'holdVotes'},halfVote:{to:'holdVotes'},becomePresident:{to:'becomePresident'},
  untap:{to:'untap'},shuffleIn:{to:'shuffleIn'},search:{to:'search'},massZone:{to:'massZone'},shopPile:{to:'shopPile'},playShopTop:{to:'playShopTop'},nameCard:{to:'nameCard'},
  revealTop:{to:'revealTop'},reveal:{to:'reveal'},noTargetUnits:{to:'noTargetUnits'},copyCard:{to:'copyCard'},vp:{to:'vp'},chooseOne:{to:'chooseOne'},forEachDistrict:{to:'forEachDistrict'},
  inThatD:{to:'inThatD'},pickDistrict:{to:'pickDistrict'},byDistrict:{to:'byDistrict'},againByPurge:{to:'againByPurge'},manual:{to:'manual'}
};
// Old persistent mods that became other kinds of rule (saved custom rules may still use them): mod name -> the abilities that replace it.
const LEGACY_MODS={
  chooseType:a=>[{on:'zone',to:['play'],do:[{a:'choose',what:'faction',as:'type',scope:'card',...(a.not?{not:a.not}:{})}]},{on:'persistent',mod:'gainFaction',gfac:'var:type',scope:'self',do:[]}],
  mustTarget:()=>[{on:'replace',event:'chooseTarget',restrict:'self',do:[]}],
  targetCost:a=>[{on:'replace',event:'targeted',match:{by:'opp',self:true},cost:{pop:+a.n||0},do:[]}],
  resentment:()=>[{on:'replace',event:'killOrPurge',match:{by:'opp',of:'notBy',kind:'unit'},do:[{a:'target',tgt:{kind:'unit',where:'any',owner:'evBy'},what:'is killed instead',silent:true}],redirect:{card:'last',to:'discard'}}]
};
