const {chromium}=require('C:/Users/colin/race-game/rl/node_modules/playwright');const fs=require('fs');
const D='C:/Users/colin/race-game/reports/district-bg/v4/';const V3='C:/Users/colin/race-game/reports/district-bg/v3/';
const [,, room, out, scale]=process.argv; const S=parseFloat(scale||'1');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
await p.goto('http://127.0.0.1:5173');await p.waitForTimeout(2500);
await p.locator('button:has-text("Start game")').first().click();await p.waitForTimeout(4000);
const r64=fs.readFileSync(room).toString('base64'), o64=fs.readFileSync(V3+'overlay_c.png').toString('base64');
await p.evaluate(async ([r64,o64,S])=>{
  const P=await import('/node_modules/.vite/deps/pixi__js.js?v=b7efe6c5');
  const load=async b=>{const i=new Image();i.src='data:image/png;base64,'+b;await i.decode();return i};
  const t=window.__table;
  t.layers.lanes.children.forEach(c=>{if(c.constructor.name==='Graphics'&&c.eventMode==='static'&&c.cursor)c.alpha=0});
  const ov=new P.Sprite(P.Texture.from(await load(o64)));t.layers.bg.addChild(ov);
  const rm=new P.Sprite(P.Texture.from(await load(r64)));rm.position.set(-170,-96);t.layers.bg.addChild(rm);
  if(S!==1){for(const n of ['bg','lanes','cards','hud']){const l=t.layers[n];l.pivot.set(960,456);l.position.set(960,456);l.scale.set(S)}}
},[r64,o64,S]);
await p.waitForTimeout(600);await p.screenshot({path:out});await b.close()})()
