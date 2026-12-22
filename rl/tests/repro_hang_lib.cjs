/* Shared helper for repro_hang_*.cjs: replays one synergy-measurement job (free card pair X,Y for player P + a cost-matched random
   pair for the opponent, both seats, seeded) in ONE page. If the page stops answering for 25 s it pauses V8 over CDP and prints the
   JS stack, the last log lines and the game state. Exit code 1 = hang reproduced, 0 = both games finished.
   Env: RACE_WEIGHTS (default E:/race-rl/runs/cf1/champion.json), FIX=1 caps ability nesting depth (G.abDepth>60 -> ability is skipped)
   to show that a depth guard in runAbility removes the freeze. */
const path = require('path'), fs = require('fs');
const REPO = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(REPO, 'rl', 'node_modules', 'playwright'));
const URL = require(path.join(REPO, 'pagebuild.cjs')).pageUrl(REPO);
const h32 = s => { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 } return h >>> 0 };
const mul = a => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
module.exports = async function replay(job) {
  const wjson = fs.readFileSync(process.env.RACE_WEIGHTS || 'E:/race-rl/runs/cf1/champion.json', 'utf8');
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'] });
  const p = await browser.newPage(); await p.goto(URL, { waitUntil: 'load' }); await p.waitForFunction(() => typeof rlPlaySeeded === 'function');
  await p.evaluate(a => { RL.train = rlLoad(JSON.parse(a)) }, wjson);
  if (process.env.FIX) await p.evaluate(() => { const o = runAbility; runAbility = function (c, ab, pl, d, ex) { if ((G.abDepth || 0) > 60) { log('(depth cap) skipped ' + def(c).name); return Promise.resolve() } return o.apply(this, arguments) } });
  const c = await p.context().newCDPSession(p); await c.send('Debugger.enable');
  const rnd = mul(h32(job.r + '|' + job.X + '|' + job.Y + '|' + job.k));
  const seed = Math.floor(rnd() * 4294967296) >>> 0, rq = Math.floor(rnd() * 4294967296) >>> 0;
  console.log('job', JSON.stringify(job), 'seed', seed);
  const res = await Promise.race([p.evaluate(async ({ job, seed, rq }) => {
    const elig = SHOP_POOL.filter(k => CARDS[k] && !CARDS[k].starter && !CARDS[k].token && CARDS[k].status === 'auto');
    const cost = k => (+CARDS[k].cost) || 0;
    let a = rq >>> 0; const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
    const sub = (c, excl) => { const cc = cost(c); let cands = elig.filter(k => !excl.includes(k) && cost(k) === cc);
      if (!cands.length) { let best = 1e9; for (const k of elig) { if (excl.includes(k)) continue; const d = Math.abs(cost(k) - cc); if (d < best) best = d } cands = elig.filter(k => !excl.includes(k) && Math.abs(cost(k) - cc) === best) }
      return cands[Math.floor(rnd() * cands.length)] };
    const X = job.X, Y = job.Y, X2 = sub(X, [X, Y]), Y2 = sub(Y, [X, Y, X2]); const out = [];
    for (const seatP of [0, 1]) {
      window.__prog = { seatP, P: [X, Y], Q: [X2, Y2], seed };
      const cfg = { kind: 'net', net: RL.train, temp: 0, useBestGene: false, search: false };
      const seats = [_rlMakeSeat(cfg), _rlMakeSeat(cfg)];
      const free = seatP === 0 ? [[X, Y], [X2, Y2]] : [[X2, Y2], [X, Y]];
      const SEN = '__free_card__', origMk = mk; let seen = [0, 0], dn = false;
      const restore = () => { if (dn) return; dn = true; mk = origMk; for (let t = 0; t < 2; t++) { const i = STARTER.lastIndexOf(SEN); if (i >= 0) STARTER.splice(i, 1) } };
      STARTER.push(SEN, SEN);
      mk = function (id, owner) { if (id === SEN) { const cd = origMk(free[owner][seen[owner]++], owner); if (owner === 1 && seen[1] >= 2) restore(); return cd } return origMk(id, owner) };
      let prom; try { prom = rlPlaySeeded(seats, seed, {}) } finally { restore() }
      const o = await prom; out.push({ seatP, winner: o.winner, hung: o.hung, rounds: o.rounds });
    }
    return out;
  }, { job, seed, rq }), new Promise(r => setTimeout(() => r('STALL'), 25000))]);
  if (res !== 'STALL') { console.log('FINISHED (no hang):', JSON.stringify(res)); await browser.close(); return 0 }
  console.log('HANG REPRODUCED: page unresponsive for 25 s');
  let done; const fin = new Promise(r => done = r);
  c.on('Debugger.paused', async ev => {
    console.log('STACK (top 22):\n  ' + ev.callFrames.slice(0, 22).map(f => f.functionName + ' ' + f.url.split('/').pop() + ':' + (f.location.lineNumber + 1)).join('\n  <- '));
    try { const s = await c.send('Debugger.evaluateOnCallFrame', { callFrameId: ev.callFrames[0].callFrameId, expression: 'JSON.stringify({prog:window.__prog,round:G.round,phase:G.phase,cur:G.cur,vp:G.players.map(p=>p.vp),inPlay:G.districts.map(d=>d.name+": "+d.cards.map(c=>def(c).name+"("+G.players[c.owner].name+")").join(", ")),log:G.log.slice(0,8)},null,1)' }); console.log('STATE', s.result.value) } catch (e) { console.log('state err', e.message) }
    done();
  });
  c.send('Debugger.pause').catch(() => {});
  await Promise.race([fin, new Promise(r => setTimeout(r, 8000))]);
  setTimeout(() => process.exit(1), 200);
  return 1;
};
