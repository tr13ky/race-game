#!/usr/bin/env node
// The two election rules: a local election costs 1 held vote (1, 2, then 3 with the Debug choice), an overthrow needs all 3 Districts. Also the vote defaults (human,
// online) and the old rules a player-made puzzle from before the change keeps. Usage: node cardtests/election-rules.cjs <codeDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'electest-'));
fs.writeFileSync(path.join(tmp,'p.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir,{base:true}));

async function tests(){
  const out=[];const T=(name,ok,extra)=>out.push({name,ok:!!ok,extra:ok?'':JSON.stringify(extra===undefined?null:extra)});
  const realOffer=offerPolicy;
  window.loop=async()=>{};window.offerPolicy=async()=>{};window.handoff=async()=>{};
  // np seats, all human (their commit is scripted); ctl[d] = the seat that controls District d (null: empty)
  const board=(np,ctl)=>{newGame(['A','B','C','D'].slice(0,np),false,{ai:[]});G.president=0;
    G.players.forEach(p=>{p.bank=0;p.vp=0;p.hand=[]});
    G.districts.forEach((d,i)=>{d.policy={...NO_POLICY};d.corps=[];d.cards=[];if(ctl[i]!=null){const c=mk('militia',ctl[i]);c.faceUp=true;d.cards.push(c)}});
    return G};
  const realStep=step;
  // run an election: held = each seat's votes, plans = the local elections each seat asks for
  const elect=async(held,plans=[],pres=[])=>{const asked=[];G.players.forEach((p,i)=>p.bank=held[i]||0);
    window.step=async(mode,p,x)=>{if(mode!=='vote')return null;asked[p.idx]={amt:x.amt,plan:x.plan.slice(),locs:x.locs.slice()};return {cand:p.idx,amt:pres[p.idx]||0,locs:plans[p.idx]||[],store:0}};
    try{await election()}finally{window.step=realStep}return asked};
  const locals=i=>G.log.filter(l=>l.startsWith(G.players[i].name+' wins a local election')).length;

  T('the price is 1 vote',localCost()===1&&localCost(2)===1&&localTotal(3)===3);
  // ---- local elections ----
  board(2,[0,1,null]);await elect([1,0],[[0]]);
  T('1 held vote wins a local election: +1 VP',G.players[0].vp===1&&locals(0)===1,[G.players[0].vp,G.log.slice(0,5)]);
  board(2,[0,0,null]);await elect([1,0],[[0,1]]);
  T('1 vote buys exactly one local election',G.players[0].vp===1&&locals(0)===1,[G.players[0].vp]);
  board(2,[0,1,null]);await elect([3,0],[[0,0,0]]);
  T('a District gives no second local election in one Election',G.players[0].vp===1&&locals(0)===1,[G.players[0].vp]);
  await elect([1,0],[[0]]);
  T('the same District can be won again at the next Election',G.players[0].vp===2,[G.players[0].vp]);
  board(2,[0,1,null]);await elect([3,0],[[1,2]]);
  T('no local election in a District you do not control',G.players[0].vp===0,[G.players[0].vp]);
  for(const np of [3,4]){
    board(np,[0,1,2]);await elect([1,1,1,0],[[0,1,2],[0,1,2],[0,1,2]]);
    T(np+' players: each wins only the District they control, 1 vote each',G.players.slice(0,3).every(p=>p.vp===1)&&(np<4||G.players[3].vp===0),G.players.map(p=>p.vp));
  }
  // ---- the Debug choice: 1, 2, then 3 votes ----
  const rise=(np,ctl)=>{board(np,ctl);G.localRising=true};
  rise(2,[null,null,null]);
  T('rising: the price is 1, 2, 3',String([0,1,2].map(n=>localCost(n)))==='1,2,3'&&localCost()===1&&localTotal(3)===6&&String([0,1,2,3,5,6,9].map(v=>localMax(v,3)))==='0,1,1,2,2,3,3');
  // three Districts: 6 votes buy all three, 5 two (2 left over), 3 two, 2 one
  for(const [votes,wins,left] of [[6,3,0],[5,2,2],[3,2,0],[2,1,1]]){
    rise(2,[0,0,0]);G.overthrew=null;
    const keep=G.districts[0].cards[0];keep.keep=true;   // marked Entrenched: leftover votes go on it
    const realOver=wouldOverthrow;window.wouldOverthrow=()=>false;
    try{await elect([votes,0],[[0,1,2]])}finally{window.wouldOverthrow=realOver}
    T('rising: '+votes+' votes: '+wins+' local elections, '+left+' left over',keep.votes===left&&locals(0)===wins&&G.players[0].vp===wins,[G.overthrew,keep.votes,locals(0),G.players[0].vp]);
  }
  rise(3,[0,0,1]);await elect([3,1,0],[[0,1],[2]]);
  T('rising: each player is priced separately',locals(0)===2&&locals(1)===1,[locals(0),locals(1)]);
  await elect([3,1,0],[[0,1],[2]]);
  T('rising: the price starts again at the next Election',locals(0)===4&&locals(1)===2,[locals(0),locals(1)]);
  // ---- the Debug choice: the base price ----
  const base=(b,r)=>{board(2,[0,0,0]);G.localBase=b;G.localRising=r};
  const prices=()=>String([0,1,2].map(n=>localCost(n)));
  base(2,false);
  T('base 2: 2 votes each',prices()==='2,2,2'&&localTotal(3)===6,prices());
  base(2,true);
  T('base 2, rising: 2, 3, 4',prices()==='2,3,4'&&localTotal(3)===9,prices());
  for(const b of [0,6,2.5,'3',null]){base(b,false);T('base '+JSON.stringify(b)+' counts as 1',prices()==='1,1,1',prices())}
  // ---- overthrow ----
  const over=(np,ctl)=>{board(np,ctl);return G.players.map(p=>wouldOverthrow(p))};
  T('2-0 with an empty third District is not an overthrow',!over(2,[0,0,null]).some(x=>x));
  T('2-1 is not an overthrow',!over(2,[0,0,1]).some(x=>x));
  T('3-0 is an overthrow',String(over(2,[0,0,0]))==='true,false'&&String(over(2,[1,1,1]))==='false,true');
  for(const np of [3,4]){
    T(np+' players: 2-1-0 and 2-0-0 are not overthrows',!over(np,[0,0,1]).some(x=>x)&&!over(np,[2,2,null]).some(x=>x));
    T(np+' players: all 3 Districts is an overthrow',over(np,[np-1,np-1,np-1]).filter(x=>x).length===1&&wouldOverthrow(G.players[np-1]));
  }
  board(2,[0,0,null]);await elect([0,5],[],[0,1]);
  T('2-0 goes to the vote',!G.overthrew&&G.president===1&&G.players[0].vp===0,[G.overthrew,G.president]);
  // the overthrown election: no commit step, the held votes go through prompts
  board(2,[0,0,0]);const prompts=[];const realChoose=choose;
  window.choose=async(t,o)=>{prompts.push(o.map(x=>({label:x.label,loc:x.loc})));return o[0].value};
  try{await elect([3,0])}finally{window.choose=realChoose}
  T('3-0: President without a vote, then one local election per District at 1 vote each',G.overthrew&&G.overthrew.p===0&&G.players[0].vp===5&&locals(0)===3&&prompts.length===3,[G.players[0].vp,prompts]);
  T('the prompt says 1 vote and names its District for the vote panel',prompts[0].every((o,i)=>o.loc===i&&/\(1 vote: \+1 VP/.test(o.label)),prompts[0]);
  // ---- defaults of the vote step (hot seat, and online where everyone votes at once) ----
  for(const np of [2,3,4]){
    board(np,[0,0,1]);const asked=await elect([3,1,0,0],[]);
    T(np+' players: default split keeps 1 vote per controlled District',asked[0].amt===1&&String(asked[0].plan)==='0,1'&&asked[1].amt===0&&String(asked[1].plan)==='2',asked);
    board(np,[0,0,0]);G.districts[2].cards[0].owner=1;G.fist=[1,3,0,0];const a=netVoteInfo(G.players[0]),b=netVoteInfo(G.players[1]);
    T(np+' players online: default split and clamp use the price of 1',a.amt===0&&String(a.plan)==='0'&&b.amt===2&&String(b.plan)==='2'
      &&String(netVoteClamp({...a,fist:2},{cand:0,amt:0,locs:[0,1,2],store:0},0).locs)==='0,1',[a,b]);
    G.fist=null;
  }
  rise(2,[0,0,0]);const rprompts=[];
  window.choose=async(t,o)=>{rprompts.push(o.map(x=>({label:x.label,loc:x.loc})));return o[0].value};
  try{await elect([6,0])}finally{window.choose=realChoose}
  T('rising: 3-0, one local election per District for 6 votes in all',G.players[0].vp===5&&locals(0)===3&&rprompts.length===3,[G.players[0].vp,rprompts]);
  T('rising: the prompts say 1, 2, then 3 votes',rprompts.every((q,n)=>q.length===3-n&&q.every(o=>o.label.includes('('+(n+1)+' vote'+(n?'s':'')+': +1 VP')&&o.loc!=null)),rprompts);
  for(const np of [2,3,4]){
    rise(np,[0,0,1]);const asked=await elect([3,1,0,0],[]);
    T('rising: '+np+' players: default split keeps 1 + 2 votes for two controlled Districts',asked[0].amt===0&&String(asked[0].plan)==='0,1'&&asked[1].amt===0&&String(asked[1].plan)==='2',asked);
    rise(np,[0,0,0]);G.districts[2].cards[0].owner=1;G.fist=[1,3,0,0];const a=netVoteInfo(G.players[0]),b=netVoteInfo(G.players[1]);
    T('rising: '+np+' players online: default split and clamp use the rising price',a.amt===0&&String(a.plan)==='0'&&b.amt===2&&String(b.plan)==='2'
      &&String(netVoteClamp({...a,fist:2},{cand:0,amt:0,locs:[0,1,2],store:0},0).locs)==='0'
      &&String(netVoteClamp({...a,fist:3},{cand:0,amt:0,locs:[0,1,2],store:0},0).locs)==='0,1',[a,b]);
    G.fist=null;
  }
  // ---- a player-made puzzle from before the change ----
  board(2,[0,0,null]);G.oldRules=true;
  T('old rules: 2 votes, and 2 more Districts overthrow',localCost()===2&&wouldOverthrow(G.players[0]));
  board(2,[0,1,null]);G.oldRules=true;await elect([3,0],[[0]]);
  T('old rules: a local election takes 2 votes',G.players[0].vp===1&&G.players[0].bank===0,G.players[0].vp);
  board(2,[0,1,null]);G.oldRules=true;await elect([1,0],[[0]]);
  T('old rules: 1 vote is not enough',G.players[0].vp===0);
  board(2,[null,null,null]);
  T('a new game is back on the current rules',!G.oldRules&&!G.localRising&&!G.localBase&&localCost(2)===1);
  // ---- VP is scored before policies and leftover votes ----
  // Real policy prompts, every card Entrenched (so 2 Districts held = a leftover vote has a choice). The log of prompts says who was asked what, in order.
  const play=async(np,ctl,vp,held,plans=[],pres=[],pop=[],setup)=>{board(np,ctl);if(setup)setup();const V=vpWin();G.players.forEach((p,i)=>{p.vp=vp[i]==null?0:V+vp[i];p.pop=pop[i]||0});
    const saved={choose,staysEntrenched,offerPolicy,gameWon};const asks=[];const wins=[];const labels=[];let first=null;
    window.staysEntrenched=c=>true;window.offerPolicy=realOffer;
    window.gameWon=async best=>{G.over=true;wins.push(best.idx)};
    window.choose=async(t,o,x)=>{const kind=x&&x.ai&&x.ai.kind,left=/leftover vote on which/.test(t);
      if(kind==='voteSpend'&&!left)labels.push(o[0].label);if(kind==='policy'&&!first)first={vp:G.players[0].vp,locals:locals(0)};
      asks.push(left?'leftover '+G.actor:kind==='policy'?'policy '+t.split(' ')[0]+' '+x.pick.districts.join(''):kind+' '+G.actor);return kind==='policy'?-1:o[0].value};
    try{await elect(held,plans,pres)}finally{Object.assign(window,saved)}
    return {asks,wins,labels,first,vp:G.players.map(p=>p.vp-V),policies:asks.filter(a=>a.startsWith('policy')),over:G.over}};
  let r=await play(2,[0,0,1],[-2,null],[5,1],[[0],[2]],[1]);
  T('the President reaching the target ends the game: no policy prompt, no leftover vote prompt',r.over&&String(r.wins)==='0'&&!r.asks.length&&G.fist===null&&G.actor===null,r);
  T('every local election is still scored before the game ends',r.vp[0]===1&&G.players[1].vp===1,[r.vp,G.players[1].vp]);
  r=await play(2,[0,0,1],[null,-1],[5,1],[[0],[2]],[1]);
  T('a local election reaching the target ends the game: no policy prompt, no leftover vote prompt',r.over&&String(r.wins)==='1'&&!r.asks.length,r);
  r=await play(2,[0,0,1],[-5,-5],[5,3],[[0,1],[2]],[0,2]);
  T('nobody reaches it: the President\'s policy first, then each player\'s local policies and leftover votes',!r.over&&!r.wins.length&&
    String(r.asks)==='policy B 012,policy B 2,policy A 0,policy A 1,leftover 0,leftover 0,leftover 0',r);
  T('nobody reaches it: VP is the same as before',r.vp[0]===-3&&r.vp[1]===-2,r.vp);
  r=await play(2,[0,null,null],[-1,-1],[1,2],[[0]],[0,2]);
  T('two players reach it: the higher VP wins',String(r.wins)==='1'&&r.vp[0]===0&&r.vp[1]===1&&!r.asks.length,r);
  for(const w of [0,1]){
    r=await play(2,[0,null,null],[-1,-2],[1,2],[[0]],[0,2],w?[0,3]:[3,0]);
    T('two players level on VP: popularity breaks the tie (seat '+w+')',String(r.wins)===String(w)&&r.vp[0]===0&&r.vp[1]===0,r);
  }
  r=await play(2,[0,0,0],[-2,null],[3,2]);
  T('an overthrow that reaches the target with the President\'s 2 VP: no prompts at all',r.over&&G.overthrew&&String(r.wins)==='0'&&!r.asks.length&&r.vp[0]===0,r);
  r=await play(2,[0,0,0],[-3,null],[3,2]);
  T('an overthrow stops asking at the local election that reaches the target',r.over&&String(r.wins)==='0'&&String(r.asks)==='voteSpend 0'&&r.vp[0]===0,r);
  r=await play(2,[0,0,0],[-9,null],[3,0]);
  T('an overthrow short of the target: all local elections first, then their policies',!r.over&&r.asks.map(a=>a.split(' ')[0]).join()==='voteSpend,voteSpend,voteSpend,policy,policy,policy,policy'&&r.vp[0]===-4,r);
  // ---- the rising price with the new order: 3 local elections at 1, 2, 3 votes, all scored before the first policy ----
  const rising=()=>{G.localRising=true};const pols='policy A 012,policy A 0,policy A 1,policy A 2';
  const noOver=()=>{rising();window.wouldOverthrow=()=>false};const realOver=wouldOverthrow;
  try{r=await play(2,[0,0,0],[],[9,0],[[0,1,2]],[1],[],noOver)}finally{window.wouldOverthrow=realOver}
  const stored=()=>G.districts.reduce((a,d)=>a+d.cards.reduce((b,c)=>b+(c.votes||0),0),0);
  T('rising, planned: 3 local elections for 1 + 2 + 3 votes, then the policies, then the 2 leftover votes',!G.overthrew&&locals(0)===3&&G.players[0].vp===5&&
    r.first&&r.first.locals===3&&r.first.vp===5&&String(r.asks)===pols+',leftover 0,leftover 0'&&stored()===2,[r,stored()]);
  r=await play(2,[0,0,0],[],[8,0],[],[],[],rising);
  T('rising, overthrow: prompts at 1, 2, 3 votes, then the policies, then the 2 leftover votes',G.overthrew&&locals(0)===3&&
    r.labels.map(l=>(l.match(/\((\d+) vote/)||[])[1]).join()==='1,2,3'&&r.first&&r.first.locals===3&&r.first.vp===5&&
    String(r.asks)==='voteSpend 0,voteSpend 0,voteSpend 0,'+pols+',leftover 0,leftover 0'&&stored()===2,[r,stored()]);
  return out;
}

(async()=>{
  const b=await chromium.launch().catch(()=>chromium.launch({channel:'chrome'}));const p=await b.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.goto('file://'+path.join(tmp,'p.html'));
  const res=await p.evaluate(`(${tests})()`);
  await b.close();fs.rmSync(tmp,{recursive:true,force:true});
  for(const r of res)if(!r.ok)console.log('FAIL',r.name,r.extra.slice(0,600));
  for(const e of errors)console.log('FAIL page error',e);
  const bad=res.filter(r=>!r.ok).length+errors.length;
  console.log(`election-rules: ${res.length-res.filter(r=>!r.ok).length} passed, ${bad} failed`);
  process.exit(bad?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
