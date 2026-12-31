// PEPE, the two renamed cards (old ids kept) and the new popularity of AI Polycule and Chinese Businesswoman.
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const N=(n,setup,run,expect)=>t(n,setup,run,expect,{subject:false}); // no card under test in the setup
const OV=(tag,x={})=>({c:'Voter',tag,o:'opp',...x});
const PE=['pe'];
// how often the log names a line; the log is newest first and holds the whole case
const probe=(name,expr)=>['probe',name,expr];
const runs=probe('runs',"G.log.filter(l=>/^Phase End: .*PEPE\\./.test(l)).length");
const moves=probe('moves',"G.log.filter(l=>/takes? control of PEPE/.test(l)).length");
const big=[OV('a'),OV('b'),OV('c')]; // 3 Attack against PEPE's 2
// 3 or 4 players: a fresh game inside the case. atk = each seat's number of Voters in the Capital; PEPE starts with seat `holder`.
const multi=(n,np,holder,atk,pres,want)=>N(n,{},[['aprobe','r',`
  newGame(['A','B','C','D'].slice(0,${np}),false,{sim:true,ai:[]});const g=(0,eval)('G');g.president=${pres};g.phase='Phase end';
  g.districts.forEach(d=>{d.cards=[];d.corps=[];d.policy={...NO_POLICY}});
  const put=(id,o)=>{const c=mk(id,o);c.faceUp=true;g.districts[0].cards.push(c);return c};
  const pepe=put('pepe',${holder});${JSON.stringify(atk)}.forEach((k,o)=>{for(let i=0;i<k;i++)put('voter',o)});
  await cardsPhaseEnd();
  return [pepe.owner,g.log.filter(l=>/^Phase End: .*PEPE\\./.test(l)).length]`]],{probe:{r:[want,1]}});

module.exports={
  'PEPE':[
    N('stats, faction and id',{},[probe('s',"(d=>[d.name,d.pop,d.atk,d.cost,d.factions.join(),SHOP_POOL.includes('pepe'),!!d.token,!!d.starter,d.status])(CARDS.pepe)")],
      {probe:{s:['PEPE',4,2,2,'Child',true,false,false,'auto']}}),
    t('has all card types and 1 vote',{d0:['PEPE']},[probe('f',"[factionsOf(A.tags.S).length,votesOn(A.tags.S)]")],{probe:{f:[9,1]}}),
    N('printed text',{},[probe('x',"CARD_TEXT.PEPE")],{probe:{x:'Has all card types.\nHas 1 {vote}.\nPhase End: The player who controls this District gains control of this card.'}}),
    t('Phase End: the opponent controls the District and gains PEPE; it runs once (I am President, so the opponent comes after me)',
      {d0:['PEPE',...big]},[PE,runs,moves],{card:{S:{ctl:'opp',votesOn:'=1'}},loc:{S:'d0'},probe:{runs:1,moves:1}}),
    t('...and once when the opponent is President (their turn in the order came first)',
      {president:'opp',d0:['PEPE',...big]},[PE,runs],{card:{S:{ctl:'opp'}},probe:{runs:1}}),
    t('the votes and counters on it stay on it',{d0:[{c:'PEPE',votes:2,atkMod:1},...big,OV('d')]},[PE],{card:{S:{ctl:'opp',votesOn:'=3',atk:'=3',atkMod:'=1'}}}),
    t('a tie for the District (its own Attack counts for me): nothing happens',{d0:['PEPE',OV('a'),OV('b')]},[PE,moves],{card:{S:{ctl:'me'}},probe:{moves:0}}),
    t('I control the District already: nothing happens',{d0:['PEPE',OV('a')]},[PE,moves],{card:{S:{ctl:'me'}},probe:{moves:0}}),
    t('an automatic trigger: no prompt, and nothing that reacts to targeting fires',{d0:['PEPE','Victim Blamer',{c:'Satan',o:'opp'}]},[PE],
      {card:{S:{ctl:'opp'}},d:{'me.pop':0},check:[['no card prompt',(a,b,r)=>!r.trace.some(x=>/^chooseCard/.test(x))]]}),
    t('silenced: it stays',{d0:[{c:'PEPE',sil:true},...big]},[PE],{card:{S:{ctl:'me'}}}),
    t('a District where control goes by popularity: that rule decides',{d0:['PEPE',...big]},
      [['aprobe','p',"G.districts[0].policy={...POLICIES.find(p=>/determined by \\{pop\\}/.test(p.text))}"],probe('how',"[controlRule(0),controller(0)]"),PE],{card:{S:{ctl:'me'}},probe:{how:['pop',0]}}),
    t('Clean up: it goes to its new controller\'s discard',{d0:['PEPE',...big]},[PE,['cleanup']],{loc:{S:'opp.discard'}}),
    t('held until end of turn (MK Ultra), a third side of the District gaining it keeps it for good',{d0:['PEPE',...big]},
      [probe('set',"A.tags.S.retTo=1"),PE,['cleanup']],{loc:{S:'opp.discard'}}),
    t('held until end of turn and its holder controls the District: nothing happens, so it still goes back',{d0:['PEPE']},
      [probe('set',"A.tags.S.retTo=1"),PE,['cleanup']],{loc:{S:'opp.discard'}}),
    multi('3 players: the third player controls the District and gains it, once',3,0,[0,1,3],0,2),
    multi('3 players: it moves to a player later in the order and does not run again',3,1,[0,1,4],1,2),
    multi('3 players: two tied at the top: nothing happens',3,0,[0,3,3],0,0),
    multi('4 players: the fourth player gains it',4,2,[0,1,0,4],2,3),
  ],
  'Confederate Statue':[
    N('new name, old id, same stats',{},[probe('s',"(d=>[d.name,d.pop,d.atk,d.cost,d.factions.join(),d.img,slug('Confederate Statue'),Object.values(CARDS).some(c=>c.name==='Supreme Commander')])(CARDS['supreme-commander'])")],
      {probe:{s:['Confederate Statue',-3,4,3,'Fascist','cards/supreme-commander.webp','supreme-commander',false]}}),
    N('data saved under the old names moves to the new ones (a newer entry wins)',{},[probe('m',"[renameKeys({'Supreme Commander':1,'Chinese Businessman':2}),renameKeys({'Supreme Commander':1,'Confederate Statue':3}),newName('Chinese Businessman')]")],
      {probe:{m:[{'Chinese Businesswoman':2,'Confederate Statue':1},{'Confederate Statue':3},'Chinese Businesswoman']}}),
  ],
  'Chinese Businesswoman':[
    N('new name and popularity, old id',{},[probe('s',"(d=>[d.name,d.pop,d.atk,d.cost,d.factions.join(),d.img,slug('Chinese Businesswoman')])(CARDS['chinese-businessman'])")],
      {probe:{s:['Chinese Businesswoman',1,1,3,'Corporate,Foreigner','cards/chinese-businessman.webp','chinese-businessman']}}),
  ],
  'Cartel':[
    t('a bot takes every unit in its discard (no None for it)',{me:{discard:['Voter','Protestor']},d0:['Cartel']},[probe('on',"(G.players[0].ai=makeAI('hard'),G.players[0].ai.eps=0,1)"),['act',0],probe('b',"(G.players[0].ai=null,G.players[0].discard.length)")],{probe:{b:0}}),
  ],
  'AI Polycule':[
    N('popularity 1, the rest unchanged',{},[probe('s',"(d=>[d.pop,d.atk,d.cost,d.factions.join()])(CARDS['ai-polycule'])")],{probe:{s:[1,1,1,'Corporate,Progressive']}}),
  ],
};
