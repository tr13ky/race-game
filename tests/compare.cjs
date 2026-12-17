// node compare.cjs a.json b.json  : exact log comparison per game, first diff line, plus winner/vp/round and log-kind multiset
const fs=require('fs');const [a,b]=[2,3].map(i=>JSON.parse(fs.readFileSync(process.argv[i],'utf8')));
const kind=l=>l.replace(/\d+/g,'#').replace(/^.*?(takes|gains|loses|plays|kills|purges|draws|moves|reveals|buys|triggers|activates).*$/,'$1');
let same=0,wsame=0;
a.games.forEach((g,i)=>{const h=b.games[i];if(!h){console.log('missing game',g.seed);return}
  const eq=JSON.stringify(g.log)===JSON.stringify(h.log);if(eq)same++;
  if(g.winner===h.winner&&JSON.stringify(g.vp)===JSON.stringify(h.vp)&&g.round===h.round)wsame++;
  if(!eq){let k=0;while(k<g.log.length&&g.log[k]===h.log[k])k++;
    console.log(`seed ${g.seed}: DIFF at line ${k} (of ${g.log.length}/${h.log.length}); winner ${g.winner}->${h.winner} vp ${g.vp}->${h.vp}`);
    console.log('   A:',g.log[k]);console.log('   B:',h.log[k])}});
console.log(`exact-identical logs: ${same}/${a.games.length}; same winner+vp+round: ${wsame}/${a.games.length}; errors A ${a.errors.length} B ${b.errors.length}`);
