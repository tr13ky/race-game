// Regression cases for slice D (owner's rulings). Same format as cases.cjs; run.cjs appends them to each card's cases.
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const V=(tag,x={})=>({c:'Voter',tag,...x}),OV=(tag,x={})=>({c:'Voter',tag,o:'opp',...x});
const ACT=['act',0];
const probe=(n,body)=>['aprobe',n,body];
const take=(tag,who,until='leaves')=>probe('take',`takeControl(A.tags['${tag}'],G.players[${who}],'${until}');return 1`);
const END=['cleanup'];
const C={};module.exports=C;

/* D1: no ownership. Whoever controls a card owns it; only printed "until end of turn" control gives it back, and only if it is still in play. */
C['Anunnaki']=[
  t('D1 steal then kill: it goes to MY discard',{d0:['Anunnaki',V('m'),OV('o')]},[ACT,['kill','o']],{loc:{o:'me.discard'}},{picks:['o']}),
  t('D1 steal then purge: MY purge pile',{d0:['Anunnaki',V('m'),OV('o')]},[ACT,['purge','o']],{loc:{o:'me.purged'}},{picks:['o']}),
  t('D1 steal then bounce (Self Insert returns cards to their controllers): MY hand',{d0:['Anunnaki',V('m'),OV('o')],d1:['Self Insert']},[ACT,['act',0,'Self Insert']],{loc:{o:'me.hand'}},{picks:['o']}),
  t('D1 steal then Clean up without Entrench: MY discard',{d0:['Anunnaki',V('m'),OV('o')]},[ACT,probe('e',`A.tags.o.entX=0;return 1`),END],{loc:{o:'me.discard'}},{picks:['o']}),
  t('D1 steal a stolen card: the last controller keeps it',{d0:['Anunnaki',V('m'),OV('o')]},[take('o',0),take('o',1),['kill','o']],{loc:{o:'opp.discard'}})];
C['Alien']=[t('D1 a stolen card goes on top of the CONTROLLER\'s deck',{d0:['Alien',OV('o')]},[take('o',0),ACT],{loc:{o:'me.deck'}},{picks:['o']})];
C['Redact']=[t('D1 a stolen card is Classified by its controller',{d0:['Redact',OV('o')]},[take('o',0),ACT],{loc:{o:'me.classified'}},{picks:['o']})];
C['MK Ultra']=[
  t('D1 until end of turn: returns at end of turn (then Clean up discards it to ITS side)',{president:'me',d0:['MK Ultra',OV('o')]},[ACT,END],{loc:{o:'opp.discard'}},{picks:['o']}),
  t('D1 until end of turn: an Entrenched unit is back under the opponent after the turn',{president:'me',d0:['MK Ultra',{c:'Blonde',tag:'o',o:'opp'}]},[ACT,END],{loc:{o:'d0'},card:{o:{ctl:'opp'}}},{picks:['o']}),
  t('D1 it left play while controlled: it stays mine after the turn',{president:'me',d0:['MK Ultra',OV('o')]},[ACT,['kill','o'],END],{loc:{o:'me.discard'}},{picks:['o']}),
  t('D1 bounced while borrowed: stays in my hand, and playing it again it is mine',{president:'me',d0:['MK Ultra',OV('o')],d1:['Self Insert']},[ACT,['act',0,'Self Insert'],['play','o',2],END],{loc:{o:'me.discard'}},{picks:['o']}),
  t('D1 borrowed then taken for good: does not return',{president:'me',d0:['MK Ultra',{c:'Blonde',tag:'o',o:'opp'}],d1:['Self Insert']},[ACT,take('o',1),take('o',0),END],{card:{o:{ctl:'me'}}},{picks:['o']})];
C['GOD']=[t('D1 played from the opponent\'s purge pile: mine for good',{opp:{purged:['Voter']},d0:['GOD']},[ACT,['kill','Voter']],{loc:{Voter:'me.discard'}},{picks:['Voter','d1']})];
C['Exorcist']=[t('D1 played from the opponent\'s purge pile: mine for good',{opp:{purged:['Voter']},d0:['Exorcist']},[['pe'],['kill','Voter']],{loc:{Voter:'me.discard'}},{picks:['Voter']})];
C['Clockwork Elves']=[t('D1 "under your control": the opponent\'s card is mine after it leaves play',{opp:{deck:['Protestor']},d0:['Clockwork Elves']},[ACT,probe('k',"const c=G.districts.flatMap(d=>d.cards).find(c=>c.id===slug('Protestor'));await toDiscardByEffect(c,true);return 1")],{loc:{Protestor:'me.discard'}},{picks:['d1','none']})];
C['UFO']=t('D1 a stolen unit taken by UFO is mine, in my hand',{d0:['UFO',OV('o')]},[ACT],{loc:{o:'me.hand'}},{picks:['o']});

/* D2: Fentanyl's once per turn is used up only by saying yes. */
const ASKED=n=>[`asked ${n}x to purge`,(a,b,r)=>r.trace.filter(x=>/Fentanyl: purge/i.test(x)).length===n];
const AS=(tag)=>['act',0,tag];
const FB=()=>({president:'opp',d0:[OV('a'),OV('b'),OV('c')],d1:['Fentanyl','Assassinate','Assassinate','Assassinate']});
C['Fentanyl']=[
  t('D2 declining lets me be asked again; yes uses it up',FB(),[AS('Assassinate'),AS('Assassinate#2'),AS('Assassinate#3')],
    {loc:{a:'opp.discard',b:'opp.purged',c:'opp.discard'},check:[ASKED(2)]},{picks:['a','No','b','Yes','c'],subject:'Fentanyl'}),
  t('D2 a bot keeps its own good card and is asked about the next one (no loop)',{president:'opp',d0:[{c:'Blonde',tag:'a'},OV('b')],d1:['Fentanyl','Assassinate','Assassinate']},[probe('ai',`me.ai={};return 1`),AS('Assassinate'),AS('Assassinate#2')],
    {loc:{a:'me.discard',b:'opp.purged'}},{picks:['a','b'],subject:'Fentanyl'})];

/* D3: "When this enters a District, Activate:" is a real Activate. */
const LOG=(re,n)=>[`${n} log lines matching ${re}`,a=>a.log.filter(l=>re.test(l)).length===n];
const vp=(tag)=>({c:tag});
C['Synthetic Flock']=[
  t('D3 entering counts as activating (Satan draws) and does not use Activate: Move',{me:{hand:['Synthetic Flock'],deck:['Voter','Voter','Voter']},d2:['Satan']},[['play','S',2]],{d:{'me.hand':0,'me.pop':2},card:{S:{act:false}}},{subject:'Synthetic Flock'}),
  t('D3 Activate: Move still works and the move activates the entry again (Satan draws twice: Move + entry)',{me:{deck:['Voter','Voter','Voter']},d0:['Synthetic Flock'],d2:['Satan']},[ACT],{loc:{S:'d2'},d:{'me.hand':1,'me.pop':2}},{picks:['d2']}),
  t('D3 silenced: moving it activates nothing',{me:{deck:['Voter']},d0:[{c:'Synthetic Flock',sil:true}],d2:['Satan']},[probe('mv',`const c=A.tags.S;removeCard(c);G.districts[2].cards.push(c);movedInPlay(c);await flushPending();return 1`)],{d:{'me.hand':0,'me.pop':0}})];
C['Lizard']=[t('D3 Operative Paperclip (Conspiracy) entering is a Conspiracy activated',{me:{hand:['Operative Paperclip']},d0:['Lizard']},[['play','Operative Paperclip',0]],{card:{S:{votes:1}}})];
C['Q']=[t('D3 an entry Activate of a Conspiracy here: target unit gains +2 Attack',{me:{hand:['Operative Paperclip']},d1:['Q',V('m')]},[['play','Operative Paperclip',1]],{card:{m:{atk:2}}},{picks:['m'],subject:'Q'})];
C['Crisis Actor']=[t('D3 copies all its Activates: the entry Activate of Operative Paperclip, for its District',{d1:['Crisis Actor','Operative Paperclip']},[ACT],{d:{'me.pop':3}},{picks:['Operative Paperclip'],subject:'Crisis Actor'})];
C['Deepfake']=[t('D3 copies the entry Activate of Popstar for its District (B: gain 10 popularity, the played AI costs 1)',{d1:['Deepfake','Popstar']},[ACT],{d:{'me.pop':9}},{picks:['d0','Popstar'],subject:'Deepfake'})];
C['Alcohol']=[
  t('D3 activates an entry-only card again (Popstar B), then purges it',{d1:['Alcohol','Popstar']},[ACT],{d:{'me.pop':10},loc:{Popstar:'me.purged'}},{picks:['Popstar'],subject:'Alcohol'}),
  t('D3 Synthetic Flock: choose between its entry Activate and Activate: Move',{d2:['Alcohol','Synthetic Flock']},[ACT],{d:{'me.pop':2},loc:{'Synthetic Flock':'me.purged'}},{picks:['Synthetic Flock','When this enters'],subject:'Alcohol'})];
C['Insurance CEO']=[t('D3 its entry Activate fires "activated" (Satan draws)',{me:{hand:['Insurance CEO'],deck:['Voter','Voter']},d0:['Satan']},[['play','S',0]],{d:{'me.hand':0,'d0.corps':1}},{subject:'Insurance CEO'})];
C['Ex CEO']=[t('D3 entry: District A corporations, and Satan draws for it',{me:{hand:['Ex CEO'],deck:['Voter','Voter']},d0:['Satan']},[['play','S',0]],{d:{'me.hand':0,'d0.corps':2}},{subject:'Ex CEO'})];

/* D4: wager anything you could pay (down to -10); the caster wins ties; the winner keeps the shop card. */
const WH=(n,v)=>[`${n} can wager up to ${v}`,(a,b,r)=>r.trace.some(x=>new RegExp(`${n}: how much popularity.*\\| \\*?${v}\\}`).test(x)&&!new RegExp(`\\| ${v+1}\\}`).test(x))];
C['Hyperstition']=[
  t('D4 can wager popularity you do not have, down to -10; the winner pays and keeps the shop card',{me:{pop:0},opp:{pop:-4},shop:['Protestor'],d0:['Hyperstition']},[ACT,probe('k',"const c=G.districts.flatMap(d=>d.cards).find(c=>c.id===slug('Protestor'));await toDiscardByEffect(c,true);return 1")],
    {d:{'opp.pop':0,'me.pop':-8},check:[WH('Me',10),WH('Opp',6),['card in my discard',a=>a.me.discard.length===1]]},{picks:['Protestor',6,9,'d1']}),
  t('D4 the caster wins ties',{me:{pop:0},opp:{pop:0},shop:['Protestor'],d0:['Hyperstition']},[ACT,probe('k',"const c=G.districts.flatMap(d=>d.cards).find(c=>c.id===slug('Protestor'));await toDiscardByEffect(c,true);return 1")],{d:{'opp.pop':0},check:[['card in my discard',a=>a.me.discard.length===1]]},{picks:['Protestor',3,3,'d1']}),
  t('D4 a bot deep in debt wagers nothing; a healthy bot offers a little',{me:{pop:0},opp:{pop:-8},shop:['Protestor'],d0:['Hyperstition']},[probe('w',`me.ai={w:{...W_DEFAULT},eps:0,style:'',noEff:true};opp.ai={w:{...W_DEFAULT},eps:0,style:'',noEff:true};const d={kind:'wager',res:'pop',card:mk(slug('Ex CEO'),0)};const o=[...Array(21).keys()].map(i=>({value:i}));const r=[aiChoose(opp,'',o.slice(0,3),d),aiChoose(me,'',o.slice(0,11),d)];me.ai.w={};const z=aiChoose(me,'',o.slice(0,11),d);me.ai=opp.ai=null;return r[0]===0&&r[1]<=5&&z>=0&&z<=5`)],{probe:{w:true}})];
C['Battle Droid']=[t('D1 election swap: a stolen card swapped into my deck stays mine',{me:{deck:['Protestor']},d0:['Battle Droid',OV('o')]},
  [take('o',0),probe('s',`await runAbility(A.tags.S,{on:'phaseEnd',quiet:true,do:[{a:'swap',with:'deckTop',tgt:{kind:'card',where:'here',owner:'me'}}]},me);return 1`)],{loc:{o:'me.deck'}},{picks:['o']})];

/* D5: each card can be revealed from Classified only once per turn. Every window is answered "reveal", so an endless loop would hit the depth/count limit. */
const LOOP=()=>probe('rev',`const ch=window.choose,cc=window.chooseCard;let n=0;window.clsAutoPass=()=>false;
  window.choose=(t,o,x)=>{if(/respond to/.test(t)){if(o.some(q=>/^Yes, show/.test(q.label)))return Promise.resolve(1);const r=o.find(q=>q.value&&q.value.uid);if(r&&++n<=10)return Promise.resolve(r.value);return Promise.resolve(null)}
    const k=(o||[]).find(q=>/^Classify/.test(String(q.label)));if(k)return Promise.resolve(k.value);return ch(t,o,x)};
  window.chooseCard=(t,f)=>{const cs=G.districts.flatMap(d=>d.cards).filter(f);return Promise.resolve(cs.find(c=>c.id===slug('Redact')||c.id===slug('Space Laser'))||null)};
  try{G.ui={mode:'activate',p:0};await applyTool(A.tags.V1,'act');await flushPending();const first=n;
    await applyTool(A.tags.V2,"act");await flushPending();const same=n-first;
    G.round++;await applyTool(A.tags.V3,'act');await flushPending();return [first,same,n-first-same>0]}finally{window.choose=ch;window.chooseCard=cc}`);
const P3=[{c:'Protestor',tag:'V1'},{c:'Protestor',tag:'V2'},{c:'Protestor',tag:'V3'}];
C['Space Laser']=[t('D5 alone: Classifies itself, one reveal a turn, and again next turn',{me:{classified:[{c:'Space Laser',tag:'L'}]},d0:P3},[LOOP()],{probe:{rev:[1,0,true]}},{subject:'V1'}),
  t('D5 with Redact: one reveal each a turn',{me:{classified:[{c:'Space Laser',tag:'L'},{c:'Redact',tag:'R'}]},d0:P3},[LOOP()],{probe:{rev:[2,0,true]}},{subject:'V1'})];
C['Redact']=C['Redact'].concat([t('D5 two Redacts: one reveal each a turn',{me:{classified:[{c:'Redact',tag:'R1'},{c:'Redact',tag:'R2'}]},d0:P3},[LOOP()],{probe:{rev:[2,0,true]}},{subject:'V1'})]);
