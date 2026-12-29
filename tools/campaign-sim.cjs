#!/usr/bin/env node
// Play the campaign headless: a bot takes the player's seat against each president.
//   node tools/campaign-sim.cjs [--games 200] [--levels medium,hard] [--jobs N] [--rounds file] [--only id,id] [--mode both|campaign|single] [--retries 30] [--seed 1]
// campaign: whole campaigns with carry-over (a loss retries the round from its entry state; after --retries losses in a row the run moves on
//           with that entry state, so later rounds still get played). "first" = win % of the first attempt, "all" = of every attempt.
// single:   each round on its own, from the starting deck (+ the round's card pick).
const fs=require('fs'),path=require('path'),os=require('os');
const ROOT=path.resolve(__dirname,'..');
const {chromium}=require(path.join(ROOT,'cardtests','pw.cjs'));
const {buildHtml}=require(path.join(ROOT,'pagebuild.cjs'));
const arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>=0?process.argv[i+1]:d};
const games=+arg('games',200),levels=String(arg('levels','medium,hard')).split(','),modes=arg('mode','both');
const jobs=+arg('jobs',0)||Math.max(1,Math.min(8,os.cpus().length));
const retries=+arg('retries',30),seed=+arg('seed',1);
const file=path.resolve(arg('rounds',path.join(ROOT,'ui','src','campaign','rounds.json')));
const only=arg('only')?String(arg('only')).split(','):null;

// ---- runs in the page ----
function install(){
  window.SIM={
    // one election; {won, turns, result, bought, capped}
    game(round,state,level,pick){
      return new Promise(res=>{
        let done=false,timer=null,g=null;
        const end=r=>{if(done)return;done=true;clearTimeout(timer);const bought=g.campaign.slots.filter(s=>s.sold).length;g.over=true;setTimeout(()=>res({turns:g.round,bought,...r}),20)};
        campaignStart(round,state,{pick,ai0:makeAI(level),sim:true,
          onEnd:result=>end({won:result.won,result}),
          onOver:best=>{if(!best)end({won:false,capped:true,result:campaignResult(G)})}}); // 40 turns without a winner
        g=G;timer=setTimeout(()=>end({won:false,hung:true,result:campaignResult(g)}),20000);
      });
    }
  };
}

// A branching campaign (v2) is played as a plain list: its fights, following each win from the start, then the rest.
// Choices, branches, lives and effects are not simulated.
function asLadder(data){
  if(data.v!==2)return data;
  const nodes=data.nodes||{},seen=new Set(),order=[],todo=[data.start.node];
  while(todo.length){
    const id=todo.shift(),n=nodes[id];if(!n||seen.has(id))continue;seen.add(id);
    if(n.type==='fight'){order.push(id);todo.unshift(n.win&&n.win.to)}
    else for(const o of [n.next,n.else,n.win,n.lose,...(n.choices||[]),...(n.rules||[])])if(o&&o.to)todo.push(o.to);
  }
  for(const [id,n] of Object.entries(nodes))if(n.type==='fight'&&!order.includes(id))order.push(id);
  console.log(`branching campaign: playing its ${order.length} fights as a plain list (choices and branches are left out)`);
  return {v:1,start:{deck:data.start.deck,money:data.start.money},
    rounds:order.map(id=>({...nodes[id],id,deck:nodes[id].deck||[],pick:nodes[id].pick||[],shop:nodes[id].shop||[]}))};
}

(async()=>{
  const data=asLadder(JSON.parse(fs.readFileSync(file,'utf8')));
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'campsim-')),page=path.join(tmp,'p.html');
  fs.writeFileSync(page,buildHtml(ROOT,{base:true}));
  const browser=await chromium.launch();
  const errors=[],warnings=new Set();
  const pages=await Promise.all(Array.from({length:jobs},async(_,w)=>{
    const p=await browser.newPage();p.on('pageerror',e=>errors.push(String(e.stack||e).slice(0,400)));
    await p.goto('file://'+page);await p.evaluate(`(${install})()`);
    await p.evaluate(s=>{let a=s>>>0;Math.random=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}},seed*1000+w);
    return p}));
  const n=data.rounds.length,ids=data.rounds.map(r=>r.id);
  const blank=()=>ids.map(()=>({first:0,firstN:0,all:0,allN:0,turns:0,bought:0,capped:0,hung:0,gaveUp:0,deck:0,money:0}));
  for(const level of levels){
    for(const mode of ['campaign','single'].filter(m=>modes==='both'||modes===m)){
      const stats=blank(),t0=Date.now();let next=0,cleared=0;
      await Promise.all(pages.map(async p=>{
        while(next<games){next++;
          const out=await p.evaluate(async a=>{
            const rolled=campaignRoll(a.data);const rows=[];let state=campaignStartState(rolled),clean=true;
            const pickOf=r=>r.pick.length?r.pick[Math.floor(Math.random()*r.pick.length)]:null;
            for(let i=0;i<rolled.rounds.length;i++){
              const r=rolled.rounds[i];if(a.only&&!a.only.includes(r.id)&&a.mode==='single')continue;
              const entry=a.mode==='campaign'?state:campaignStartState(rolled),pick=pickOf(r);let g,tries=0;
              do{g=await SIM.game(r,entry,a.level,pick);tries++;
                rows.push({i,first:tries===1,won:g.won,turns:g.turns,bought:g.bought,capped:!!g.capped,hung:!!g.hung,deck:entry.deck.length,money:entry.money})
              }while(a.mode==='campaign'&&!g.won&&tries<a.retries);
              if(a.mode!=='campaign')continue;
              if(g.won)state={deck:g.result.deck,purged:g.result.purged,money:g.result.money};
              else{clean=false;rows.push({i,gaveUp:true});state={...entry,deck:pick?campaignConfig(r,entry,{pick}).playerDeck:entry.deck}}
            }
            return {rows,clean,warnings:rolled.warnings};
          },{data,level,mode,retries,only});
          out.warnings.forEach(w=>warnings.add(w));if(mode==='campaign'&&out.clean)cleared++;
          for(const r of out.rows){const s=stats[r.i];if(r.gaveUp){s.gaveUp++;continue}
            s.allN++;s.all+=r.won;s.turns+=r.turns;s.bought+=r.bought;s.capped+=r.capped;s.hung+=r.hung;
            if(r.first){s.firstN++;s.first+=r.won;s.deck+=r.deck;s.money+=r.money}}
        }
      }));
      console.log(`\n## player seat: ${level}, ${mode==='campaign'?`${games} whole campaigns with carry-over (${((Date.now()-t0)/1000).toFixed(0)}s); ${cleared} finished without giving up a round`:`each round alone from the starting deck, ${games} games each (${((Date.now()-t0)/1000).toFixed(0)}s)`}`);
      console.log('round                       brain      vp  win% first'+(mode==='campaign'?'  win% all  attempts':'')+'  turns  buys  deck  money  notes');
      data.rounds.forEach((r,i)=>{const s=stats[i];if(!s.allN)return;const pc=(a,b)=>(100*a/b).toFixed(1).padStart(5);
        console.log(`${String(i+1).padStart(2)} ${r.id.padEnd(24)} ${String(r.brain).padEnd(9)} ${String(r.vp).padStart(3)}  ${pc(s.first,s.firstN)}     ${mode==='campaign'?`${pc(s.all,s.allN)}  ${String(s.allN).padStart(8)}  `:''}${(s.turns/s.allN).toFixed(1).padStart(5)}  ${(s.bought/s.allN).toFixed(1).padStart(4)}  ${(s.deck/s.firstN).toFixed(1).padStart(4)}  ${(s.money/s.firstN).toFixed(1).padStart(5)}  ${[s.gaveUp&&`gave up ${s.gaveUp}`,s.capped&&`40-turn cap ${s.capped}`,s.hung&&`hung ${s.hung}`].filter(Boolean).join(', ')}`)});
    }
  }
  if(warnings.size)console.log('\nwarnings:\n  '+[...warnings].join('\n  '));
  if(errors.length)console.log(`\n${errors.length} page errors, first:\n  `+[...new Set(errors)].slice(0,5).join('\n  '));
  await browser.close();fs.rmSync(tmp,{recursive:true,force:true});
  process.exitCode=errors.length?1:0;
})().catch(e=>{console.error(e);process.exit(1)});
