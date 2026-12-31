// Regression scenarios for fix slice C (same case format as cases.cjs).  Run: node cardtests/fixes-c.cjs <codeDir> [--out f.json] [--verbose]
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const V=(tag,x={})=>({c:'Voter',tag,...x}),OV=(tag,x={})=>({c:'Voter',tag,o:'opp',...x});
const ACT=['act',0];
const NP=(re,n)=>[`${n} prompts matching ${re}`,(a,b,r)=>r.trace.filter(x=>re.test(x)).length===n];
const LOG=re=>[`log matches ${re}`,a=>a.log.some(l=>re.test(l))];
const vOf=(n,tag)=>['probe',n,`votesOn(A.tags['${tag}'])`];
const set=(k,v)=>['set',k,v];
const probeA=(n,body)=>['aprobe',n,body];
const move=(tag,d)=>probeA('mv',`const c=A.tags['${tag}'];removeCard(c);G.districts[${d}].cards.push(c);movedInPlay(c);await flushPending()`);
const STRIP=probeA('pol',`G.districts[0].policy={...POLICY_DATA.find(p=>/lose Entrench/.test(p.text))}`);
const C={};module.exports=C;

C['DD']=[
  t('C1 removing a conditional vote: condition off then on never goes below 0 and does not give it back',{opp:{pop:7},d0:['DD',{c:'TV Ad',o:'opp'}]},
    [ACT,vOf('removed','TV Ad'),set('opp.pop',0),vOf('off','TV Ad'),set('opp.pop',7),vOf('on','TV Ad'),set('opp.pop',0),probeA('gain',`A.tags['TV Ad'].votes++;return votesOn(A.tags['TV Ad'])`)],
    {probe:{removed:1,off:0,on:1,gain:1}},{picks:['TV Ad'],subject:'DD'}),
  t('C1 a card left without its condition takes nothing from the other votes at pickup',{opp:{pop:7},d0:['DD',{c:'TV Ad',o:'opp'},OV('o')]},
    [ACT,ACT,['probe','x','(A.tags.S.activated=false,1)'],ACT,set('opp.pop',0),['election']],{check:[LOG(/Votes picked up: Me \d+, Opp 1\./)]},{picks:['TV Ad','TV Ad'],subject:'DD'})];
C['TV Ad']=[
  t('C1 leaving play resets the removed votes',{me:{pop:7},d0:['TV Ad']},[probeA('a',`const c=A.tags.S;removeVotes(c,2);discardCard(c);G.players[0].discard.splice(G.players[0].discard.indexOf(c),1);c.faceUp=true;G.districts[0].cards.push(c);return votesOn(c)`)],{probe:{a:2}})];
C['Baby Rattler']=[
  t('C2 cards revealed together: one popularity total, one clamp, no momentary -10',{me:{pop:-8},d0:[{c:'Baby Rattler',fd:true}],d1:[{c:'Bull',fd:true}]},
    [['reveal'],['probe','hit','!!me.hit10']],{d:{'me.pop':-1},probe:{hit:false}},{subject:false}),
  t('C2 a final total of -10 still locks vote pickup',{me:{pop:-8},d0:[{c:'Baby Rattler',fd:true}]},[['reveal'],['probe','hit','!!me.hit10']],{d:{'me.pop':-2},probe:{hit:true}},{subject:false})];
C['Black Bloc']=[
  t('C3 counts for "exactly 3 units here" in another District',{d0:['Black Bloc'],d1:['Anunnaki',OV('o')]},[ACT],{card:{o:{ctl:'me'}}},{picks:['o'],subject:'Anunnaki'}),
  t('C3 an enemy Black Bloc is an enemy unit in every District (Confederate Statue)',{d2:['opp:Black Bloc'],d0:['Confederate Statue']},[['pe']],{d:{'me.vp':0}},{subject:'Confederate Statue'}),
  t('C3 kill all units in a District hits it (Bat)',{d0:['Black Bloc'],d2:['Bat'],d1:[V('m')]},[['discardEffect','Bat']],{loc:{'Black Bloc':'me.discard',m:'me.discard'}},{picks:['d1'],subject:false}),
  t('C3 all units in a District lose Attack (Gay Frogs)',{d0:[{c:'Black Bloc',atkMod:3}],d1:['Gay Frogs']},[ACT],{card:{'Black Bloc':{atk:-1}}},{picks:['d1','No'],subject:'Gay Frogs'}),
  t('C3 an effect run over several Districts hits it once',{d0:['Black Bloc'],d1:[V('m')]},
    [probeA('e',`const x={p:me,card:A.tags.m,d:1,vars:{},did:true};await runSteps(x,[{a:'forEach',over:'districts',do:[{a:'modify',stat:'atk',n:1,on:'allHere'}]}])`)],
    {card:{'Black Bloc':{atkMod:1},m:{atkMod:1}}},{subject:false}),
  t('C3 counting it in each District still counts it each time',{d0:['Black Bloc'],d1:[V('a'),V('b')],d2:[V('c'),V('d')]},
    [['probe','n','[0,1,2].map(i=>cardsAt(i).length).join()']],{probe:{n:'1,3,3'}},{subject:false})];
C['Hyperstition']=[
  t('C4 shop card: the auction winner owns it',{opp:{pop:5},shop:['Protestor'],d0:['Hyperstition']},[ACT,probeA('d',`const c=G.districts.flatMap(d=>d.cards).find(c=>c.id===slug('Protestor'));await toDiscardByEffect(c,false)`)],{check:[['goes to the winner discard',a=>a.opp.discard.length===1&&a.me.discard.length===0]]},
    {picks:['Protestor',2,0,'d1']}),
  t('C4 (D1: no ownership) a card from a player zone becomes the winner\'s',{opp:{pop:5},me:{discard:['Protestor']},d0:['Hyperstition']},[ACT,['discardEffect','Protestor']],{loc:{Protestor:'opp.discard'}},{picks:['Protestor',2,0,'d1']})];
C['Think Tank']=[
  t('C5 played by another card: type chosen before it activates',{me:{discard:['Think Tank']},d0:['Hyperstition'],d1:['Black Bloc']},[ACT],{card:{'Think Tank':{votes:2}}},
    {picks:['Think Tank',0,0,'d1','Progressive'],subject:'Hyperstition'}),
  t('C5 moving it does not ask again',{d0:['Think Tank']},[move('S',1)],{check:[NP(/choose a card type/i,2)]}),
  t('C5 a fresh play asks again',{d0:['Think Tank']},[['discardEffect','S'],['play','S',1]],{check:[NP(/choose a card type/i,3)]})];
C['Fentanyl']=t('C6 targeting a corporation neither triggers it nor uses it up',{corps:{d0:[['opp',1]]},d0:['Fentanyl','5G Tower','Alien',OV('o')]},
  [['act',0,'5G Tower'],['act',0,'Alien']],{loc:{o:'opp.purged'}},{picks:['Move target corporation',0,'d1','o','Yes']});
C['Panther']=[
  t('C7 moving it does not ask anything',{d0:['Panther']},[move('S',1)],{d:{'me.pop':0},check:[NP(/Panther:/,0)]}),
  t('C7 playing it asks nothing',{me:{hand:['Panther']}},[['play','S',0]],{d:{'me.pop':0},check:[NP(/Panther:/,0)]})];
C['Internet Forum Consultant']=[
  t('C8 only one other unit: nothing happens',{me:{deck:['Voter']},d0:['Internet Forum Consultant',V('m')]},[ACT],{card:{m:{votes:0}},d:{'me.hand':0},check:[LOG(/nothing happens/)]},{picks:['m']}),
  t('C8 two other units: works',{me:{deck:['Voter']},d0:['Internet Forum Consultant',V('m'),V('n')]},[ACT],{card:{m:{votes:1}},d:{'me.hand':1}},{picks:['m','n']})];
C['UFO']=t('C9 may take your own unit',{d0:['UFO',V('m'),OV('o')]},[ACT],{loc:{m:'me.hand'}},{picks:['m']});
C['Unhoused']=[
  t('C10 while Entrenched it cannot leave play',{d0:['Unhoused']},[['kill','S']],{loc:{S:'d0'}}),
  t('C10 in a District where cards lose Entrench it can be killed',{d0:['Unhoused']},[STRIP,['kill','S']],{loc:{S:'me.discard'}}),
  t('C10 silenced it can be killed',{d0:[{c:'Unhoused',sil:true}]},[['kill','S']],{loc:{S:'me.discard'}})];

if(require.main===module){ // the main run loads this file too; this runs only its cards
  const args=process.argv.slice(2);if(!args.includes('--only'))args.push('--only',Object.keys(C).join(','));
  const r=require('child_process').spawnSync(process.execPath,[require('path').join(__dirname,'run.cjs'),...args],{stdio:'inherit'});process.exit(r.status);
}
