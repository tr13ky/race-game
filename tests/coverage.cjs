// Coverage with a per-card node-side timeout (relaunches the browser after a hang). RACE_DIR selects the build.
// Every card x every trigger: put the card in play with a seeded board, fire each of its
// abilities with AI (random-ish) choices, then let the game run 2 more normal rounds.
// Usage: node coverage.cjs [cardSlug ...]
const {open:open0}=require('/mnt/project-files/dev/race-tests/lib.cjs');
let open=open0;
(async()=>{
  let {browser,page,errors}=await open();
  const only=process.argv.slice(2);
  const ids=await page.evaluate(o=>Object.keys(CARDS).filter(k=>k!=='card-back'&&(!o.length||o.includes(k))),only);
  const fails=[];let hangs=[];
  for(const id of ids){
    const before=errors.length;
    const TO=new Promise(res=>setTimeout(()=>res('NODE-TIMEOUT'),25000));
    let r=await Promise.race([TO,page.evaluate(async id=>{
      const T0=Date.now();const errs=[];
      const onErr=e=>errs.push(String(e.reason&&e.reason.stack||e.reason||e.message||e).split('\n').slice(0,3).join(' | '));
      addEventListener('unhandledrejection',onErr);addEventListener('error',onErr);
      const orig=playRound;let rounds=0;let done;const fin=new Promise(r=>done=r);
      const realChoose=window._choose||null;
      async function body(){
        const P=G.players;const c=mk(id,0);
        P.forEach(p=>{drawCards(p,5);p.net=0;p.vpStart=p.vp;p.money=8});
        const pool=SHOP_POOL.filter(k=>k!==id);
        // seed: 1-2 cards per player per district, a Classified card, discard and purge piles
        G.districts.forEach((d,di)=>P.forEach(p=>{for(let k=0;k<1+(di%2);k++){const s=mk(rand(pool),p.idx);s.faceUp=true;d.cards.push(s)}}));
        P.forEach(p=>{p.classified.push(mk(rand(pool),p.idx));p.discard.push(mk(rand(pool),p.idx),mk(rand(pool),p.idx))});
        G.districts.forEach((d,i)=>{if(i<2)d.corps.push({owner:i%2,val:2})});
        G.phase='Activate';G.round=1;
        c.faceUp=true;G.districts[0].cards.push(c);addPop(P[0],def(c).pop);onPlayed(c,0);await flushPending();
        const opp=mk(id,1);opp.faceUp=true;G.districts[1].cards.push(opp);onPlayed(opp,1);await flushPending();
        const abs=def(c).rule.abilities||[];
        for(const ab of abs){
          if(G.over)break;
          if(!c||!inPlay(c)){const d0=G.districts[0];removeCard&&removeCard(c);resetCard&&resetCard(c);c.faceUp=true;d0.cards.push(c)}
          if(ab.on==='activate'||ab.on==='phaseEnd'){c.activated=false;await runAbility(c,ab,P[0]);}
          else if(ab.on==='whenever'){const other=allInPlay().find(k=>k!==c&&k.owner===0)||c;fireEvent(ab.event,ab.scope==='self'?c:other,ab.scope==='opp'?1:0);fireEvent(ab.event,c,1);}
          else if(ab.on==='zone'){for(const to of (ab.to||[])){const z={discard:'discard',hand:'hand',purge:'purged',classified:'classified',top:'deck',deck:'deck'}[to];c.__from=(ab.from||['play'])[0];if(z){removeCard(c);P[0][z].push(c)}zoneMoved(c,to);await flushPending();if(!inPlay(c)){removeCard(c);c.faceUp=true;c.owner=0;G.districts[0].cards.push(c)}}}
          else if(ab.on==='bought'){await afterBuy(P[0],mk(id,0))}
          else if(ab.on==='buyCost'){await payBuyCost(P[0],mk(id,0))}
          await flushPending();
        }
        // read persistent effects / stats on every card
        allInPlay().forEach(k=>{atkOf(k);staticVotes(k);staysEntrenched(k)});G.districts.forEach((_,i)=>{controller(i);power(i,0)});
        await entrenchCosts();
        await cardsPhaseEnd();await flushPending();
      }
      window.playRound=async function(){
        rounds++;
        if(rounds===1){try{await body()}catch(e){errs.push('body: '+String(e.stack||e).split('\n').slice(0,3).join(' | '))}G.districts.forEach(d=>d.cards.forEach(k=>k.activated=true));}
        if(G.over)return;
        try{await orig()}catch(e){errs.push('round: '+String(e.stack||e).split('\n').slice(0,3).join(' | '))}
        if(rounds>=2){G.over=true;done('ok')}
      };
      newGame(['A','B'],false,{ai:[makeAI('medium'),makeAI('medium')],pool:'all',sim:true,onOver:()=>done('over')});
      const res=await Promise.race([fin,new Promise(r=>setTimeout(()=>r("hang"),8000))]);
      G.over=true;window.playRound=orig;
      removeEventListener('unhandledrejection',onErr);removeEventListener('error',onErr);
      return {ms:Date.now()-T0,res,errs,abs:(def(mk(id,0)).rule.abilities||[]).map(a=>a.on).join(',')};
    },id)]);
    if(r==='NODE-TIMEOUT'){hangs.push(id);console.log(id,'HANG(node timeout, relaunching)');try{await browser.close()}catch(e){}({browser,page,errors}=await open());continue}
    const pe=errors.slice(before);
    if(r.res==='hang')hangs.push(id);
    if(r.errs.length||pe.length)fails.push({id,abs:r.abs,errs:[...new Set([...r.errs,...pe])].slice(0,4)});
    console.log(id,(r.errs.length||pe.length)?'ERR':r.res,r.ms+'ms');
  }
  console.log(`\n${ids.length} cards tested. ${fails.length} with errors. ${hangs.length} hung: ${hangs.join(', ')}`);
  for(const f of fails)console.log(`- ${f.id} [${f.abs}]\n    `+f.errs.join('\n    '));
  await browser.close();
  process.exit(fails.length||hangs.length?1:0);
})().catch(e=>{console.error('RUNNER CRASH',e);process.exit(2)});
