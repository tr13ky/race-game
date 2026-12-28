#!/usr/bin/env node
// The two election rules: a local election costs 1 held vote, an overthrow needs all 3 Districts. Also the vote defaults (human,
// online) and the old rules a player-made puzzle from before the change keeps. Usage: node cardtests/election-rules.cjs <codeDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('./pw.cjs');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'electest-'));
fs.writeFileSync(path.join(tmp,'p.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir,{base:true}));

async function tests(){
  const out=[];const T=(name,ok,extra)=>out.push({name,ok:!!ok,extra:ok?'':JSON.stringify(extra===undefined?null:extra)});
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

  T('the price is 1 vote',LOCAL_ELECTION_COST===1&&localCost()===1);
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
  // ---- a player-made puzzle from before the change ----
  board(2,[0,0,null]);G.oldRules=true;
  T('old rules: 2 votes, and 2 more Districts overthrow',localCost()===2&&wouldOverthrow(G.players[0]));
  board(2,[0,1,null]);G.oldRules=true;await elect([3,0],[[0]]);
  T('old rules: a local election takes 2 votes',G.players[0].vp===1&&G.players[0].bank===0,G.players[0].vp);
  board(2,[0,1,null]);G.oldRules=true;await elect([1,0],[[0]]);
  T('old rules: 1 vote is not enough',G.players[0].vp===0);
  board(2,[null,null,null]);
  T('a new game is back on the current rules',!G.oldRules&&localCost()===1);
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
