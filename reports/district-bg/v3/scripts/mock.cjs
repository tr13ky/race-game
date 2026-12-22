const {chromium}=require('C:/Users/colin/race-game/rl/node_modules/playwright');const fs=require('fs');
const D='C:/Users/colin/race-game/reports/district-bg/v3/';
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
await p.goto('http://127.0.0.1:5173');await p.waitForTimeout(2500);
await p.locator('button:has-text("Start game")').first().click();await p.waitForTimeout(4000);
for(const [tag,out] of [['b3','table-mock-b.png']]){
  const b64=fs.readFileSync(D+`overlay_${tag}.png`).toString('base64');
  await p.evaluate(async b64=>{
    const P=await import('/node_modules/.vite/deps/pixi__js.js?v=b7efe6c5');
    const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
    const t=window.__table;
    if(window.__ov)window.__ov.destroy();
    const sp=new P.Sprite(P.Texture.from(img));window.__ov=sp;
    t.layers.bg.addChild(sp);
    // hide the stock lane zone graphics (translucent quads and strip) so the opaque warped panel shows
    t.layers.lanes.children.forEach(c=>{if(c.constructor.name==='Graphics'&&c.eventMode==='static'&&c.cursor&&!window.__h){window.__h=1;c.alpha=0}});
  },b64);
  await p.waitForTimeout(600);
  await p.screenshot({path:D+out});
}
await b.close()})()
