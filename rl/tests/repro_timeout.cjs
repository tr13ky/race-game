#!/usr/bin/env node
/* Timeout repro/soak: plays N seeded-free self-play games (as PPO rollout does, chunk of 32 per evaluate) on W pages with a per-chunk
   watchdog; if a page does not answer in 60s it pauses the debugger (CDP) and prints the JS stack + game state of the stall.
   Usage: node rl/tests/repro_timeout.cjs [weights.json] [workers=4] [chunks=40] */
const path = require('path'), fs = require('fs');
const REPO = path.resolve(__dirname, '..', '..');
const { chromium } = require(path.join(REPO, 'rl', 'node_modules', 'playwright'));
const URL = require(path.join(REPO, 'pagebuild.cjs')).pageUrl(REPO);
const wf = process.argv[2] || 'E:/race-rl/runs/cf1/weights/current.json', NW = +process.argv[3] || 4, CH = +process.argv[4] || 40;
const W = fs.readFileSync(wf, 'utf8');
(async () => {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files', '--blink-settings=imagesEnabled=false'] });
  let next = 0, hangs = 0, games = 0; const t0 = Date.now();
  const mk = async () => { const p = await browser.newPage(); await p.goto(URL, { waitUntil: 'load' }); await p.waitForFunction(() => typeof rlRollout === 'function');
    await p.evaluate(a => { RL.train = rlLoad(JSON.parse(a)); RL.snap = null; RL.snapPool = []; }, W); return p; };
  const worker = async id => {
    let page = await mk();
    while (next < CH) {
      next++; let to; const stall = new Promise(r => { to = setTimeout(() => r('STALL'), 60000); });
      const r = await Promise.race([page.evaluate(o => rlRollout(o).then(x => x.stats.games), { games: 32, mix: { self: 1 }, sizes: { 2: 1 }, temp: 1, workerId: id }), stall]);
      clearTimeout(to);
      if (r === 'STALL') {
        hangs++;
        const c = await page.context().newCDPSession(page);
        c.on('Debugger.paused', async ev => { console.log('STACK', ev.callFrames.slice(0, 12).map(f => f.functionName + ':' + (f.location.lineNumber + 1) + ' ' + f.url.split('/').pop()).join(' <- '));
          const s = await c.send('Debugger.evaluateOnCallFrame', { callFrameId: ev.callFrames[0].callFrameId, expression: 'G?JSON.stringify({round:G.round,phase:G.phase,cur:G.cur,players:G.players.map(p=>({vp:p.vp,money:p.money,hand:p.hand.length,deck:p.deck.length,discard:p.discard.length}))}):"noG"' }); console.log('STATE', s.result.value); });
        await c.send('Debugger.enable'); await c.send('Debugger.pause'); await new Promise(r => setTimeout(r, 3000));
        try { await page.close(); } catch (e) {} page = await mk();
      } else games += r;
    }
    await page.close();
  };
  await Promise.all(Array.from({ length: NW }, (_, i) => worker(i)));
  console.log(`games=${games} stalls=${hangs} secs=${((Date.now() - t0) / 1000).toFixed(0)}`);
  await browser.close(); process.exit(hangs ? 1 : 0);
})();
