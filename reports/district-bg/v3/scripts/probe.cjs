const {chromium}=require('C:/Users/colin/race-game/rl/node_modules/playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
await p.goto('http://127.0.0.1:5173');await p.waitForTimeout(2500);
await p.locator('button:has-text("Start game")').first().click();await p.waitForTimeout(4000);
await p.screenshot({path:'C:/Users/colin/race-game/reports/district-bg/v3/probe.png'});
console.log(JSON.stringify(await p.evaluate(()=>{const m=window.__table.m;const f=y=>[0,1,2].map(i=>[m.laneL(i,y),m.laneR(i,y)]);return {s:m.s,W:m.W,H:m.H,laneTop:m.laneTop,strip:[m.stripY,m.stripY+m.stripH],bottom:m.laneBottom,top:f(m.laneTop),sy:f(m.stripY),sy1:f(m.stripY+m.stripH),bot:f(m.laneBottom)}})));
await b.close()})()
