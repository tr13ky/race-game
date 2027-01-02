// Default card rules: what each card does, as data the game runs.
// The in-game Card editor changes these; edits are saved in the browser and can be exported as JSON.
// Step and trigger reference: see PRIM, MODS (persistent effects), TRIGGERS and replacement effects (on:'replace') in engine.js, KEYWORDS / ACTION_ALIASES in data/keywords.js, and expressions (conditions, amounts) in data/conditions.js.
const DEFAULT_RULES=(()=>{
const T=(kind='unit',where='any',owner='any',x={})=>({kind,where,owner,...x});
const st=(a,p={})=>({a,...p});
const act=(...d)=>({on:'activate',do:d});
const actIf=(c,...d)=>({on:'activate',if:c,do:d});
const actPay=(res,n,...d)=>({on:'activate',pay:{[res]:n},do:d});
const pe=(...d)=>({on:'phaseEnd',do:d});
const peIf=(c,...d)=>({on:'phaseEnd',if:c,do:d});
const enter=(...d)=>({on:'enter',do:d});
const onDis=(...d)=>({on:'discard',do:d});
const onPur=(...d)=>({on:'purge',do:d});
const onDP=(...d)=>({on:'discardOrPurge',do:d});
const note=t=>({on:'note',do:[],text:t});
const when=(event,scope,d,x={})=>({on:'whenever',event,scope,...x,do:d});
const pers=(mod,scope,x={})=>({on:'persistent',mod,scope,...x,do:[]});
// Card variables: when played, the controller chooses a card type (kept on the card while it is in play, var:type); "is the chosen type" = gain that faction.
const chooseType=(not)=>({on:'zone',to:['play'],first:true,notMove:true,do:[st('choose',{what:'faction',as:'type',scope:'card',...(not?{not}:{})})]});
const isChosen=()=>({on:'persistent',mod:'gainFaction',gfac:'var:type',scope:'self',do:[]});
// Extra Activate this card gives to every card of a faction.
const grant=(gfac,...d)=>({on:'persistent',mod:'grantAct',gfac,scope:'self',do:d});
const ALLT={on:'persistent',mod:'allTypes',do:[]};
const man=t=>st('manual',{text:t});
const corp=(n=1,where='here')=>st('corp',{n,where});
const byD=(A,B,C)=>st('byDistrict',{A,B,C});
const pick=(...o)=>st('chooseOne',{options:o.map(([label,...d])=>({label,do:d}))});
const pickTwo=(...o)=>({...pick(...o),n:2});
// Buy box (bottom-right of the card art): effect that happens when the card is bought.
const buyAb=()=>({on:'bought',do:[st('toZone',{tgt:'self',zone:'discard'})]});
const buyPurge=()=>({on:'bought',do:[st('purge',{tgt:T('card','any','me',{zones:['play','hand','discard'],optional:true})})]});
const OTHER=()=>T('card','any','any',{notSelf:true});
const R={
'AI OVERLORDS':{abilities:[when('gainVotes','here',[st('playAI',{who:'evBy',n:'evAmount'})],{notSelf:false,outsideElection:true}),pers('entrench','everyFaction',{faction:'Parasite'})]},
'Canvasser':{votes:1,votesIf:'notPresident',abilities:[when('gainVotes','here',[st('pop',{n:'evAmount',who:'me'})],{notSelf:false}),when('entersVotes','here',[st('pop',{n:'evAmount',who:'me'})],{notSelf:false})]},
'Foreign Advisory':{abilities:[buyAb(),{on:'zone',to:['discard'],onlyCleanup:true,if:'noPresPolicy',do:[st('vp',{n:1})]}]},
'5G Tower':{entX:1,abilities:[act(pick(['Move target card',st('move',{tgt:T('card')})],['Move target corporation',st('moveCorp',{})]),st('money',{n:1,who:'me'}))]},
'Adderall':{votes:1,abilities:[act(st('moveUnitOrCorp',{}))]},
'Adrenochrome':{abilities:[act(pick(['Purge the top card of your deck',st('purge',{tgt:T('card','any','me',{zones:['top']})})],['Purge a unit you control',st('purge',{tgt:T('unit','any','me')})]),st('atk',{on:'myUnits',n:'lastAtk',if:'did'}))]},
'AI':{abilities:[act(st('discardHand',{n:1}),st('money',{n:2,who:'me',if:'did'}))]},
'AI Creative Cosiety':{abilities:[act(corp(),st('playAI',{who:'each'}))]},
'AI Polycule':{abilities:[act(st('playAI',{who:'me'}),st('playAI',{who:'me'})),pers('gainFaction','allFaction',{gfac:'Progressive',faction:'Parasite'})]},
'Alcohol':{votes:1,abilities:[act(st('target',{tgt:T('card','any','me',{notSelf:true})}),st('trigPE',{tgt:'last',reuse:true}),st('trigAct',{tgt:'last',reuse:true}),st('purge',{tgt:'last'}))]},
'Alien':{abilities:[buyAb(),act(st('toZone',{tgt:T('card','any','any',{anyZone:true}),zone:'top',to:'controller'}))]},
'All Natural Test':{abilities:[pers('atkDouble','myUnits')]},
'Antifa':{abilities:[act(st('draw',{n:1,who:'me'}),st('discardHand',{n:1,if:'notControlHere',req:true}))]},
'Anunnaki':{abilities:[actIf('units3Here',st('control',{tgt:T('unit','here','opp'),until:'leaves'}),st('entrench',{tgt:'last',n:99,if:'did'}))]},
'Assassinate':{abilities:[act(st('kill',{tgt:T('unit')}),st('toZone',{tgt:'last',zone:'classified',if:{and:['president','did']},may:true}))]},
'Assassination Attempt':{votes:1,votesIf:'controlHere',abilities:[when('unitPlayed','mineHere',[st('atk',{n:1,on:'target',tgt:'last'})])]},
'Asylum Seeker':{abilities:[buyAb(),act(st('deckToDiscard',{who:'choose'}))]},
'Auto Gecko':{abilities:[{on:'activate',must:'popNeg',do:[st('purgeTop',{n:1})]}]},
'Baby Rattler':{abilities:[act(st('killEach',{}))]},
'Ban Shrooms':{abilities:[act(st('removeVote',{n:1,tgt:T('card')}),st('classifyTop',{n:1}))]},
'Bat':{abilities:[buyAb(),act(st('move',{tgt:'self'})),onDis(st('killAll',{}))]},
'Battle Droid':{abilities:[buyAb(),{on:'buyCost',do:[st('search',{tgt:T('card','any','me',{zones:['deck','discard'],faction:'Parasite'}),n:99,min:1,zone:'purge'})]},act(st('shuffleIn',{tgt:T('card','any','any',{zones:['play','hand','classified','discard','purge','deck']})}))]},
'Bear':{entrenched:'moneyLt3',abilities:[when('bought','mine',[st('purge',{tgt:T('card','any','me',{discard:true,inPlay:false}),may:true})])]},
'Black Bloc':{abilities:[pers('allDistricts','self'),pe(st('toZone',{tgt:T('card','any','any',{faction:'Progressive'}),zone:'classified'}))]},
'Blonde':{entrenched:'always',abilities:[]},
'Book Worm':{atkPlus:'purged',entrenched:'cost',entCost:[st('purge',{tgt:T('card','any','me',{zones:['discard']})})],abilities:[]},
'Russian Bot':{abilities:[buyAb(),act(st('discardHand',{n:1}),st('votes',{n:2,on:'target',tgt:T('unit','here','any',{notSelf:true}),if:'did'}))]},
'Bull':{entrenched:'moneyGt4',abilities:[pers('shopRefresh','self')]},
'Bureaucrat':{abilities:[act(corp()),act(st('multiMove',{n:'count:corpsHere::1:'}))]},
'Cancel':{abilities:[act(st('silence',{tgt:T('card','any','any',{anyZone:true,notFaction:'Progressive'})}),st('draw',{n:1,who:'me',if:'did'}),st('draw',{n:1,who:'lastOwner',if:'did'}),st('skipDiscard',{who:'me',if:'did'}),st('skipDiscard',{who:'lastOwner',if:'did'}))]},
'Chinese Businesswoman':{abilities:[buyAb(),{on:'zone',to:['discard'],do:[corp(1,'choose')]}]},
'Clockwork Elves':{abilities:[act(st('playTop',{who:'each',ctl:'you',where:'choose'}),st('playFromHand',{n:99,optional:true}))]},
'Coyote':{entX:1,abilities:[buyAb(),pers('doubleDiscard','self')]},
'Crisis Actor':{abilities:[act(st('target',{tgt:T('card','here','any',{faction:'Conspiracy',notSelf:true,corps:true}),what:'is copied by its controller',silent:true}),st('trigAct',{tgt:'last',copy:true,byOwner:true,all:true}),st('trigPE',{tgt:'last',copy:true,byOwner:true}))]},
'Dark Money':{abilities:[act(st('money',{n:3,who:'choose1v1'}))]},
'DD':{abilities:[actIf('controlHere',st('removeVote',{n:1,tgt:T('card','here')}),st('votes',{n:2,on:'self',if:'did'}))]},
'Deepfake':{entX:1,abilities:[ALLT,pers('typesAll','self',{faction:'Parasite'}),grant('Parasite',st('trigAct',{tgt:T('card','any','any',{notFaction:'Parasite',corps:true}),reuse:true,copy:true}))]},
'Dove':{abilities:[act(st('move',{tgt:'self'})),grant('Progressive',st('draw',{n:1,who:'choose'}))]},
'Drain the Swamp':{entrenched:'always',abilities:[when('purged','any',[st('votes',{n:1,on:'self'})])]},
'Education Camp':{abilities:[buyAb(),pers('atkToVotes','district'),onDis(st('purge',{tgt:T('card','any','any',{zones:['discard'],costMax:1})}))]},
'Ex CEO':{abilities:[buyAb(),enter(byD([corp(2)],[st('destroyCorp',{where:'any',owner:'any'}),st('votes',{n:2,on:'self',if:'did'})],[st('purge',{tgt:T('card','any','any',{faction:'Parasite'})}),st('atk',{on:'myUnits',n:1})]))]},
'Exorcist':{abilities:[pe(st('play',{tgt:T('card','any','any',{zones:['purge']}),where:'here',ctl:'you'}))]},
'Fast Food':{abilities:[act(corp())]},
'Feminist':{abilities:[actPay('pop',10,st('vp',{n:1}))]},
'Fentanyl':{votes:1,abilities:[buyAb(),when('targeted','mine',[st('purge',{tgt:'last',may:true})],{once:true,onYes:true,cardsOnly:true})]},
'Fish Ins':{abilities:[buyAb(),onDis(st('toZone',{tgt:'self',zone:'hand'})),actIf('controlHere',st('draw',{n:1,who:'me'}))]},
'Florida Man':{abilities:[buyAb(),{...onDP(st('playSelf',{})),byEffect:true}]},
'Foreign AIds':{atkPlus:'discard',abilities:[buyAb(),{on:'zone',to:['discard'],do:[st('playAI',{who:'choose'})]}]},
'FOX':{abilities:[act(st('atk',{n:1,on:'target',tgt:T('unit','any','any',{faction:'Fascist',notSelf:true,distinct:true}),may:true}),st('atk',{n:1,on:'target',tgt:T('unit','any','any',{faction:'Fascist',notSelf:true,distinct:true}),may:true}))]},
'Freedom Fighter':{abilities:[act(pick(['Kill target unit the President controls',st('kill',{tgt:T('unit','any','president')})],['Destroy target corporation the President controls',st('destroyCorp',{owner:'president'})]))]},
'Gay Frogs':{abilities:[act(st('atk',{n:-1,on:'district'}),st('againByPurge',{}))]},
'Ghostly Grifter':{abilities:[ALLT,{on:'persistent',mod:'notKilled',do:[]},{on:'persistent',mod:'purgeToDiscard',do:[]},{on:'zone',to:['top','deck'],do:[st('manipulate',{n:1})]},onPur(st('votes',{n:1,on:'target',tgt:T('unit')})),onDis(st('pop',{n:2,who:'me'}))]},
'Ghosts':{abilities:[{on:'zone',to:['discard'],do:[st('purge',{tgt:'self'})]},{on:'zoneAct',zones:['purge'],do:[st('toZone',{tgt:'self',zone:'deck'}),st('toZone',{tgt:T('card','any','any',{hasVotes:true}),zone:'purge'})]}]},
'GOD':{entrenched:'always',abilities:[buyAb(),act(st('play',{tgt:T('card','any','any',{zones:['purge']}),ctl:'you'}))]},
'Hawk':{entX:1,abilities:[act(st('removeVote',{n:1,tgt:T('card','here')})),act(st('move',{tgt:'self'}))]},
'HOA':{abilities:[act(st('purge',{tgt:T('card','any','me',{discard:true})}))]},
'Hollow Earth':{abilities:[act(st('classifyTop',{n:2}))]},
'Houthi Pirates':{abilities:[buyAb(),onDis(st('buy',{may:true}),st('draw',{n:1,who:'me'}))]},
'Hyperstition':{abilities:[act(st('target',{tgt:T('card','any','any',{zones:['shop','discard','purge']}),what:'is auctioned',silent:true}),st('auction',{res:'pop',do:[st('play',{tgt:'last',where:'choose',ctl:'you'})]}))]},
'ICE':{abilities:[act(st('target',{tgt:T('unit','any','any',{notSelf:true})}),st('toZone',{tgt:'last',zone:'discard',if:'lastFac:Citizen'}),st('move',{tgt:'last',if:'lastNotFac:Citizen'})),peIf('president',st('toZone',{tgt:'self',zone:'classified'}))]},
'Illuminati Initiate':{abilities:[actIf('units3Here',st('votes',{n:1,on:'self'}),st('classifyTop',{n:1}))]},
'Info Radio Host':{abilities:[act(corp(),st('toZone',{tgt:T('card','any','any',{zones:['classified']}),zone:'purge',each:true})),when('classifiedPlayed','here',[st('atk',{n:1,on:'self'})])]},
'Intern':{abilities:[onDP(pick(['Gain $1',st('money',{n:1,who:'me'})],['Buy a card from the shop',st('buy',{})],['Refresh a card in the shop',st('refresh',{})]))]},
'Internet Forum Consultant':{abilities:[{...act(st('votes',{n:1,on:'target',tgt:T('unit','here','any',{notSelf:true,distinct:true})}),st('target',{tgt:T('unit','here','any',{notSelf:true,distinct:true})}),st('draw',{n:1,who:'lastOwner',if:'did'}),st('skipDiscard',{who:'lastOwner',if:'did'})),need:{n:2,tgt:T('unit','here','any',{notSelf:true})}}]},
'Israel':{abilities:[buyAb(),act(st('votes',{n:2,on:'self'})),when('activated','mine',[st('manipulate',{n:2})],{faction:'Conspiracy'})]},
'Lame Stream Media':{abilities:[act(corp(),st('pop',{n:'count:allCorps::1:',who:'me'}))]},
'Lizard':{entrenched:'always',abilities:[when('activated','mine',[st('votes',{n:1,on:'self'})],{faction:'Conspiracy'})]},
'M.E.T.A':{abilities:[act(corp(2)),actIf('corps9',st('winGame',{}))]},
'Macro Plastics':{abilities:[act(corp(1,'each'))]},
'Mail in Voting':{votes:10,abilities:[]},
'Masons':{abilities:[act(st('forEachDistrict',{do:[byD([st('manipulate',{n:5,if:'units3Here'})],[st('corp',{n:1,where:'here',if:'units3Here'})],[st('classifyTop',{n:2,if:'units3Here'})])]}))]},
'Master Debater':{abilities:[{on:'killed',do:[st('playSelf',{}),st('votes',{n:'prevVotes',on:'self'}),st('votes',{n:1,on:'self'})]},onPur(st('playSelf',{}),st('votes',{n:'prevVotes',on:'self'}),st('votes',{n:1,on:'self'}))]},
'Migrant Worker':{abilities:[buyAb(),act(st('draw',{n:1,who:'me'})),{on:'zoneAct',zones:['discard'],do:[st('play',{tgt:'self',where:'choose',needCorp:true})]}]},
'MK Ultra':{abilities:[actIf('president',st('control',{tgt:T('unit','any','opp'),until:'turn'}))]},
'Molotov Cocktail':{abilities:[act(st('killStrongest',{})),pers('enterAtk','district',{n:1,faction:'Progressive'})]},
'Moon':{entrenched:'always',abilities:[act(st('manipulate',{n:1})),act(st('playFromHand',{n:1}))]},
'Music Cultists':{entX:1,abilities:[actPay('pop',5,st('silence',{tgt:T('card','any','any',{anyZone:true})}))]},
'Old Enough to Vote':{votes:1,votesIf:'notPresident',abilities:[ALLT,{on:'replace',event:'targeted',match:{by:'opp',self:true},cost:{pop:3},do:[]}]},
'Operative':{votes:1,abilities:[actIf('president',st('manipulate',{n:2}))]},
'Operative Paperclip':{abilities:[enter(byD([st('manipulate',{n:2})],[st('pop',{n:3,who:'me'})],[st('purge',{tgt:T('card','any','me',{discard:true,inPlay:false})})]))]},
'Panther':{votes:2,atkPlus:'votes',entX:1,abilities:[pers('cant','self',{cant:'targetOpp'})]},
'Patriots':{abilities:[onDP(st('atk',{n:'leftAtk',on:'target',tgt:T('unit')}))]},
'Phase End Police':{abilities:[pers('noOverthrow','self'),actIf('president',st('move',{tgt:T('unit')}))]},
'Plane 2-4':{abilities:[buyAb(),act(st('move',{tgt:'self'})),act(pick(['Destroy target corporation',st('destroyCorp',{}),st('atk',{on:'myUnits',n:1,if:'did'})],['Kill a unit you control',st('kill',{tgt:T('unit','any','me')}),st('atk',{on:'myUnits',n:1,if:'did'})]))]},
'PEPE':{votes:1,abilities:[ALLT,pe(st('giveControl',{tgt:'self'}))]},
'Popstar':{abilities:[enter(byD([st('votes',{n:1,on:'allHere',faction:'Progressive'})],[st('pop',{n:10,who:'me'})],[st('draw',{n:2,who:'me'}),st('skipDiscard',{who:'me'})]))]},
'Post Birth Abortion':{abilities:[pers('skipDiscard','self'),grant('Progressive',st('purge',{tgt:T('card','any','me',{zones:['play','discard']})}),st('draw',{n:1,who:'me',if:'did'}))]},
'Pride Boys':{abilities:[pe(st('kill',{tgt:T('unit','here','any',{weaker:true})}))]},
'Proletariat':{abilities:[onDis(st('votes',{n:1,on:'target',tgt:T('unit')}))]},
'Protestor':{votes:1,entrenched:'notPresident',abilities:[act(st('atk',{n:1,on:'self'}))]},
'Proxy Pylon':{abilities:[pers('atkElsewhere','self')]},
'Purity Tester':{abilities:[ALLT,actIf('sharesType',st('votes',{n:2,on:'self'}))]},
'Q':{entX:1,abilities:[when('classifiedPlayed','here',[st('atk',{n:2,on:'target',tgt:T('unit')})]),when('activated','here',[st('atk',{n:2,on:'target',tgt:T('unit')})],{faction:'Conspiracy'})]},
'Rally':{abilities:[actPay('pop',3,st('playTop',{where:'choose'}))]},
'Real Fake News':{abilities:[act(st('pop',{n:-4,who:'opponents'}),st('manipulate',{n:2}))]},
'Macro Plastics Holding Red-40':{entX:1,abilities:[act(corp(1,'choose'),st('atk',{on:'lastD',n:'count:corpsThere::-1:'}))]},
'Redact':{abilities:[act(st('toZone',{tgt:T('card','any','any',{notSelf:true}),zone:'classified'}))]},
'Resentment':{abilities:[buyPurge(),{on:'replace',event:'killOrPurge',match:{by:'opp',of:'notBy',kind:'unit'},do:[st('target',{tgt:T('unit','any','evBy'),what:'is killed instead',silent:true})],redirect:{card:'last',to:'discard'}}]},
'Round Earth':{entrenched:'always',abilities:[act(st('classifyTop',{n:1}))]},
'Russian Bot FARM':{entrenched:'always',abilities:[buyAb(),act(st('playAI',{who:'choose'}))]},
'Rust Belt Worker':{abilities:[act(st('purge',{tgt:T('card','any','me',{zones:['hand','play']})}),st('money',{n:2,who:'me',if:'did'}))]},
'Satan':{entX:1,abilities:[buyAb(),when('activated','here',[st('draw',{n:1,who:'lastOwner'})],{notSelf:false,cardsOnly:true})]},
'Seeing Stone':{abilities:[pers('seeHidden','self'),act(corp())]},
'Self Insert':{abilities:[ALLT,act(st('massZone',{tgt:T('card','any','any',{notSelf:true}),zone:'hand',to:'controller'})),pe(st('pop',{n:-3,who:'me'}))]},
'Semi-Auto Assault Rifle':{abilities:[actIf('controlHere',st('kill',{tgt:T('unit')})),pers('enterAtk','district',{n:1,faction:'Fascist'})]},
'Shadow':{abilities:[act(st('manipulate',{n:1}))]},
'Silence':{abilities:[act(st('silence',{tgt:T('card','any','opp',{zones:['play','discard','purge']})}),st('purgeSelf',{}))]},
'Space Laser':{abilities:[act(pickTwo(['Move',st('move',{tgt:OTHER()})],['Classify',st('toZone',{tgt:OTHER(),zone:'classified'})],["Top of controller's deck",st('toZone',{tgt:OTHER(),zone:'top',to:'controller'})]))]},
'State-Assigned Body':{abilities:[ALLT,act(st('playTop',{where:'choose'}))]},
'Student Activist':{abilities:[grant('Progressive',st('pop',{n:2,who:'me'}))]},
'Subversive Socialist':{abilities:[pers('votesPlus','self',{n:1,if:'popNonNeg'}),pers('atkSet','self',{n:4,if:'popNonPos'})]},
'Confederate Statue':{entX:1,abilities:[peIf('noEnemyHere',st('vp',{n:1}))]},
'Synthetic Flock':{entrenched:'oppGainedVP',abilities:[enter(byD([st('money',{n:1,who:'me'})],[st('atk',{n:1,on:'self'})],[st('pop',{n:2,who:'me'})])),act(st('move',{tgt:'self'}))]},
'T.A.R.O.T. W.I.T.C.H.':{abilities:[act(st('choose',{what:'cardName',from:'mine',as:'named'}),st('revealTop'),st('play',{tgt:'last',where:'choose',if:{eq:[{v:'last.name'},{v:'var:named'}]}}),st('untap',{tgt:'self',may:true,if:'count:actsThis:<:2:'}))]},
'Tech Bro':{abilities:[act(corp(),st('playAI',{who:'me'}))]},
'Terrorist':{abilities:[buyAb(),onDis(st('destroyCorp',{}),st('kill',{tgt:T('unit')}))]},
'Think Tank':{abilities:[chooseType('Citizen'),isChosen(),act(st('votes',{n:{count:{owner:'me',where:'here',corps:true,faction:'var:type'}},on:'target',tgt:'self'}))]},
'To the Moon':{abilities:[when('gainMoney','mine',[st('money',{n:2,who:'me'})])]},
'Trading Card Scalper':{entX:1,abilities:[buyAb(),{on:'replace',event:'chooseTarget',restrict:'self',do:[]},onDis(st('playShopTop'))]},
'Transition':{abilities:[act(st('play',{tgt:{kind:'unit',owner:'any',zones:['discard']},ctl:'mine'}),st('gainFaction',{tgt:'last',gfac:'choose',dur:'turn',asPlayed:true}))]},
'TV Ad':{votes:2,votesIf:'popExtreme5',abilities:[]},
'UFC Announcer':{abilities:[actIf('controlConspiracyHere',corp()),when('classifiedPlayed','here',[st('atk',{n:1,on:'self'})])]},
'Unalive Vest':{abilities:[buyAb(),act(pick(['Purge target unit you control here',st('purge',{tgt:T('unit','here','me',{notSelf:true,distinct:true})})],['Kill target unit you control here',st('kill',{tgt:T('unit','here','me',{notSelf:true,distinct:true})})]),st('set',{as:'gone',value:{v:'did'}}),st('kill',{tgt:T('unit','here','any',{distinct:true}),if:{v:'var:gone'}}),st('kill',{tgt:T('unit','here','any',{distinct:true}),if:{v:'var:gone'}}))]},
'Unhoused':{entrenched:'always',abilities:[buyAb(),pers('cant','self',{cant:'leavePlay',if:'selfEnt'})]},
'Union Worker':{abilities:[actIf({cmp:[{count:{where:'hereOnly',faction:'Citizen'}},'>=',2]},st('corpChoice',{who:'me'}))]},
'Vaccination Station':{abilities:[act(corp(),st('noTargetUnits'))]},
'Vampiric Recycler':{abilities:[when('killOrPurge','mine',[st('atk',{n:1,on:'target',tgt:T('unit')})])]},
'Victim':{entX:1,abilities:[peIf('notControlHere',st('draw',{n:1,who:'me'}),st('skipDiscard',{who:'me'}))]},
'Victim Blamer':{abilities:[ALLT,when('targeted','any',[st('pop',{n:1,who:'me'})],{notSelf:false})]},
'Viking':{abilities:[when('unitPlayed','mineOther',[st('atk',{n:1,on:'target',tgt:'last'})])]},
'Voter':{votes:1,abilities:[]},
'Voter Fraud':{abilities:[actIf('controlHere',st('removeVote',{n:1,tgt:T('card')}),st('votes',{n:1,on:'self',if:'did'}))]},
'Voter ID':{abilities:[act(st('removeVote',{all:true}),st('toZone',{tgt:T('card','any','any',{zones:['hand']}),zone:'purge',each:true,force:true}))]},
'Weather':{abilities:[act(st('manipulate',{n:3}),st('draw',{n:1,who:'me'}))]},
'Weed':{votes:1,abilities:[pers('entrenchX','allFaction',{faction:'Progressive',n:1})]},
'Wiki Leaks':{abilities:[act(st('playFromHand',{n:99,optional:true}))]},
'Mafia for Hire':{abilities:[actPay('money',1,st('kill',{tgt:T('unit'),if:'popNeg'}),{...corp(),if:'popNonNeg'})]},
'Private Island Manager':{abilities:[actPay('money',1,st('silence',{tgt:T('card','any','any',{anyZone:true})}),st('untap',{tgt:'self'}))]},
'Monkey Chimera':{abilities:[actPay('money',1,st('atk',{n:2,on:'target',tgt:'self'}),st('untap',{tgt:'self'}))]},
'Lobbyist':{abilities:[actPay('money',1,st('votes',{n:1,on:'self'}),st('untap',{tgt:'self'}))]},
'Cartel':{abilities:[buyAb(),act(st('play',{tgt:T('unit','any','me',{zones:['discard']}),n:99,where:'choose',ctl:'owner',botAll:true}))]},
'Black Squares Matter':{abilities:[act(st('entrench',{tgt:'self',n:99})),{on:'whenever',event:'targeted',scope:'oppMine',notSelf:false,if:'selfEnt',do:[st('silence',{tgt:'source'}),st('purgeSelf',{})]},{on:'whenever',event:'playerTargeted',scope:'oppMine',if:'selfEnt',do:[st('silence',{tgt:'source'}),st('purgeSelf',{})]}]},
'Chemtrails':{abilities:[act(st('move',{tgt:T('unit','any','me')}),st('move',{tgt:T('unit','any','opp')}))]},
'Deep State':{abilities:[{on:'replace',event:'moved',match:{by:'me'},may:true,cost:{pop:1},do:[]}]},
'UFO':{abilities:[buyAb(),act(st('toZone',{tgt:T('unit','here','any',{notSelf:true}),zone:'hand',to:'activator'}))]},
'Inside Trader':{entrenched:'always',abilities:[when('bought','mine',[st('toZone',{tgt:'last',zone:'hand'})])]},
'Pump and Dump':{abilities:[act(st('money',{n:{v:'me.pop',atLeast:0},who:'me'}),st('purgeSelf',{}))]},
'Prophecy':{abilities:[act(st('forEach',{over:'districts',do:[st('gain',{res:'vp',n:1,who:'me',if:'units3Here'})]}))]},
'Wall Street Wolf':{abilities:[pe(st('stealCorp',{where:'here'}))]},
'Luigi':{abilities:[ALLT,when('corpCreated','opp',[st('kill',{tgt:T('unit','any','evBy')})])]},
'Paranoia':{abilities:[buyPurge(),when('classifiedPlayed','opp',[st('toZone',{tgt:T('card','any','any',{notLast:true}),zone:'classified',may:true})])]},
'Insurance CEO':{entrenched:'always',abilities:[enter(corp()),when('killed','any',[st('draw',{n:1,who:'choose'})]),when('purged','any',[st('draw',{n:1,who:'choose'})]),when('corpDestroyed','any',[st('draw',{n:1,who:'choose'})])]},
};
return R;
})();
